use super::*;

// Tiptap remains authoritative. Positions are valid only at the returned revision.
pub(super) const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS planned_items(
 note TEXT REFERENCES notes(id) ON DELETE CASCADE,
 ordinal INTEGER NOT NULL, plan TEXT NOT NULL, label TEXT NOT NULL, finished TEXT,
 PRIMARY KEY(note,ordinal)
) WITHOUT ROWID;";

pub(super) fn exists(c: &Connection) -> Result<bool> {
    Ok(
        c.prepare_cached(
            "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='planned_items'",
        )?
        .exists([])?,
    )
}

fn valid_day(value: &str) -> bool {
    value.len() == 10 && chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d").is_ok()
}

#[derive(Default)]
pub(super) struct Tasks {
    ordinal: usize,
    items: Vec<(usize, String, String, Option<String>)>,
}

impl Tasks {
    pub(super) fn visit(&mut self, node: &Value) -> Result<()> {
        let ordinal = self.ordinal;
        self.ordinal += 1;
        let attrs = &node["attrs"];
        let Some(plan) = attrs["plan"].as_str() else {
            return Ok(());
        };
        let (span, date) = plan.split_once(':').ok_or("Invalid plan")?;
        if !matches!(span, "day" | "week" | "month") || !valid_day(date) {
            return Err("Invalid plan".into());
        }
        let mut label = String::new();
        if let Some(parts) = node["content"][0]["content"].as_array() {
            for part in parts {
                if label.len() > 800 {
                    break;
                }
                if let Some(text) = part["text"]
                    .as_str()
                    .or_else(|| part["attrs"]["label"].as_str())
                {
                    label.extend(text.chars().take(200));
                }
            }
        }
        let finished = if attrs["checked"] == true {
            let date = attrs["finished"].as_str().unwrap_or(date);
            if !valid_day(date) {
                return Err("Invalid completion date".into());
            }
            Some(date.to_owned())
        } else {
            None
        };
        self.items.push((
            ordinal,
            plan.into(),
            label.chars().take(200).collect(),
            finished,
        ));
        Ok(())
    }

    pub(super) fn verify(&self, c: &Connection, id: &str) -> Result<()> {
        let mut stmt = c.prepare_cached(
            "SELECT ordinal,plan,label,finished FROM planned_items WHERE note=? ORDER BY ordinal",
        )?;
        let mut rows = stmt.query([id])?;
        for item in &self.items {
            let row = rows.next()?.ok_or("Missing planned item")?;
            if &(row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?) != item {
                return Err("Invalid planned item".into());
            }
        }
        if rows.next()?.is_some() {
            return Err("Unexpected planned item".into());
        }
        Ok(())
    }

    pub(super) fn write(self, c: &Connection, id: &str) -> Result<()> {
        c.execute("DELETE FROM planned_items WHERE note=?", [id])?;
        if !self.items.is_empty() {
            let mut insert = c.prepare_cached("INSERT INTO planned_items VALUES(?,?,?,?,?)")?;
            for (ordinal, plan, label, finished) in self.items {
                insert.execute(params![id, ordinal, plan, label, finished])?;
            }
        }
        Ok(())
    }
}

pub(super) fn overview(c: &Connection, r: &Value) -> Result<Value> {
    let from = string(&r["from"])?;
    let until = string(&r["until"])?;
    if !valid_day(from) || !valid_day(until) || from >= until {
        return Err("Invalid interval".into());
    }
    let mut tasks = Vec::new();
    let mut stmt=c.prepare("SELECT n.id,n.folder,n.title,n.revision,p.ordinal,p.plan,p.label,p.finished
        FROM planned_items p JOIN notes n ON n.id=p.note WHERE n.archived IS NULL
        AND (p.finished IS NULL OR (p.finished>=? AND p.finished<?)) ORDER BY p.plan,n.seq,p.ordinal")?;
    let mut rows = stmt.query([from, until])?;
    while let Some(row) = rows.next()? {
        tasks.push(json!({"id":row.get::<_,String>(0)?,"folderId":row.get::<_,String>(1)?,
            "title":row.get::<_,String>(2)?,"revision":row.get::<_,i64>(3)?,"ordinal":row.get::<_,i64>(4)?,
            "plan":row.get::<_,String>(5)?,"label":row.get::<_,String>(6)?,"finished":row.get::<_,Option<String>>(7)?}));
    }
    let mut deadlines = Vec::new();
    let mut stmt=c.prepare("SELECT n.id,n.folder,n.title,t.name,d.due_at,d.completed_at,d.tag
        FROM note_deadlines d JOIN notes n ON n.id=d.note JOIN tags t ON t.id=d.tag
        WHERE n.archived IS NULL AND (d.completed_at IS NULL OR
        (date(d.completed_at/1000,'unixepoch','localtime') >= ? AND date(d.completed_at/1000,'unixepoch','localtime') < ?))
        ORDER BY d.due_at")?;
    let mut rows = stmt.query([from, until])?;
    while let Some(row) = rows.next()? {
        deadlines.push(json!({"id":row.get::<_,String>(0)?,"folderId":row.get::<_,String>(1)?,
            "title":row.get::<_,String>(2)?,"label":row.get::<_,String>(3)?,"dueAt":row.get::<_,i64>(4)?,
            "completedAt":row.get::<_,Option<i64>>(5)?,"tag":row.get::<_,String>(6)?}));
    }
    let mut notes = Vec::new();
    let mut stmt = c.prepare(
        "SELECT id,folder,title,created,updated,preview FROM notes WHERE archived IS NULL AND
        ((date(created,'localtime')>=?1 AND date(created,'localtime')<?2) OR
         (date(updated,'localtime')>=?1 AND date(updated,'localtime')<?2))
        ORDER BY updated DESC,id",
    )?;
    let mut rows = stmt.query([from, until])?;
    while let Some(row) = rows.next()? {
        notes.push(
            json!({"id":row.get::<_,String>(0)?,"folderId":row.get::<_,String>(1)?,
            "title":row.get::<_,String>(2)?,"createdAt":row.get::<_,String>(3)?,
            "updatedAt":row.get::<_,String>(4)?,"preview":row.get::<_,String>(5)?}),
        );
    }
    // Include older completions for project progress and inbox triage, without
    // sending the entire history of completed tasks to the renderer.
    let mut projects = Vec::new();
    let mut stmt = c.prepare(
        "SELECT n.folder,COUNT(*),COUNT(p.finished)
         FROM planned_items p JOIN notes n ON n.id=p.note
         WHERE n.archived IS NULL GROUP BY n.folder",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        projects.push(json!({"id":row.get::<_,String>(0)?,"total":row.get::<_,i64>(1)?,
                             "done":row.get::<_,i64>(2)?}));
    }
    let mut stmt = c.prepare(
        "SELECT n.id FROM notes n WHERE n.folder='quicknotes' AND n.archived IS NULL
         AND EXISTS(SELECT 1 FROM planned_items p WHERE p.note=n.id) ORDER BY n.id",
    )?;
    let scheduled = stmt
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<std::result::Result<Vec<_>, _>>()?;
    Ok(json!({"tasks":tasks,"deadlines":deadlines,"notes":notes,
              "projects":projects,"scheduled":scheduled}))
}
