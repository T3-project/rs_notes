use super::*;
use rusqlite::{params_from_iter, Row};
const SELECT:&str="SELECT id,folder,title,created,updated,pinned,archived,revision,preview,
(SELECT group_concat(tag) FROM (SELECT tag FROM note_tags WHERE note=n.id ORDER BY position)) FROM notes n";
fn row(r: &Row) -> rusqlite::Result<Note> {
    Ok(Note {
        id: r.get(0)?,
        folder_id: r.get(1)?,
        title: r.get(2)?,
        created_at: r.get(3)?,
        updated_at: r.get(4)?,
        pinned: r.get(5)?,
        archived_at: r.get(6)?,
        revision: r.get(7)?,
        preview: r.get(8)?,
        tag_ids: r
            .get::<_, Option<String>>(9)?
            .map(|s| s.split(',').map(String::from).collect())
            .unwrap_or_default(),
        deadlines: HashMap::new(),
        timers: HashMap::new(),
        sprints: HashMap::new(),
        content: Value::Null,
    })
}
pub(super) fn get(c: &Connection, id: &str) -> Result<Note> {
    let mut n = c
        .prepare_cached(&format!("{SELECT} WHERE id=?"))?
        .query_row([id], row)?;
    n.content = document(c, id)?;
    // Legacy transfer files are opened read-only, without upgrades.
    if groups::exists(c)? {
        groups::load(c, std::slice::from_mut(&mut n))?;
    }
    Ok(n)
}
pub(super) fn info(c: &Connection, archive: bool) -> Result<Value> {
    let mut folders = vec![];
    let mut tags = vec![];
    let mut f = c.prepare(
        "SELECT f.id,f.name,coalesce(d.description,''),
         (SELECT count(*) FROM notes WHERE folder=f.id AND (archived IS NOT NULL)=?1)
         FROM folders f LEFT JOIN folder_descriptions d ON d.folder=f.id ORDER BY f.rowid",
    )?;
    for row in f.query_map([archive], |r| {
        Ok(json!({
            "id": r.get::<_,String>(0)?, "name": r.get::<_,String>(1)?,
            "description": r.get::<_,String>(2)?, "count": r.get::<_,i64>(3)?
        }))
    })? {
        folders.push(row?);
    }
    let mut s = c.prepare(
        "SELECT t.id,t.name,t.color,t.shade,g.group_name,coalesce(g.description,''),
         (SELECT count(*) FROM note_tags JOIN notes ON notes.id=note
          WHERE tag=t.id AND (archived IS NOT NULL)=?1)
         FROM tags t LEFT JOIN tag_details g ON g.tag=t.id ORDER BY t.id LIKE 'builtin:%',t.rowid",
    )?;
    for row in s.query_map([archive], |r| {
        Ok(json!({
            "id": r.get::<_,String>(0)?, "name": r.get::<_,String>(1)?,
            "color": r.get::<_,i32>(2)?, "shade": r.get::<_,Option<i32>>(3)?,
            "group": r.get::<_,Option<String>>(4)?, "description": r.get::<_,String>(5)?,
            "count": r.get::<_,i64>(6)?
        }))
    })? {
        tags.push(row?);
    }
    let (live,pinned,archived):(i64,i64,i64)=c.query_row("SELECT (SELECT count(*) FROM notes WHERE archived IS NULL),(SELECT count(*) FROM notes WHERE archived IS NULL AND pinned=1),(SELECT count(*) FROM notes WHERE archived IS NOT NULL)",[],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?)))?;
    Ok(
        json!({"folders":folders,"tags":tags,"tagGroups":groups::policies(c)?,"live":live,"pinned":pinned,"archived":archived}),
    )
}
fn pattern(s: &str) -> String {
    let mut p = String::from("*");
    for ch in s.chars() {
        match ch {
            '*' => p.push_str("[*]"),
            '?' => p.push_str("[?]"),
            '[' => p.push_str("[[]"),
            ']' => p.push_str("[]]"),
            _ => p.push(ch),
        }
    }
    p.push('*');
    p
}
pub(super) fn page(c: &Connection, q: &Value) -> Result<Value> {
    let v = q["view"].as_str().unwrap_or("all");
    let archive = v == "archive";
    let f = &q["filters"];
    let mut cond = if archive {
        "archived IS NOT NULL"
    } else {
        "archived IS NULL"
    }
    .to_string();
    let mut args = Vec::<String>::new();
    if v == "pinned" || f["pinned"] == true {
        cond.push_str(" AND pinned=1")
    }
    if let Some(id) = v
        .strip_prefix("folder:")
        .or(f["folder"].as_str().filter(|s| !s.is_empty()))
    {
        cond.push_str(" AND folder=?");
        args.push(id.into())
    }
    if let Some(tags) = f["tags"].as_array() {
        for t in tags {
            cond.push_str(" AND EXISTS(SELECT 1 FROM note_tags WHERE note=n.id AND tag=?)");
            args.push(string(t)?.into())
        }
    }
    for (key, predicate) in [
        ("folders", "folder IN (SELECT value FROM json_each(?))"),
        ("tagSets", "EXISTS(SELECT 1 FROM note_tags WHERE note=n.id AND tag IN(SELECT value FROM json_each(?)))"),
    ] {
        for set in f[key].as_array().into_iter().flatten() {
            cond.push_str(&format!(" AND {predicate}"));
            args.push(serde_json::to_string(set)?);
        }
    }
    for key in ["titles", "texts"] {
        for set in f[key].as_array().into_iter().flatten() {
            let mut parts = Vec::new();
            for value in set.as_array().ok_or("Invalid search terms")? {
                let word = folded(string(value)?);
                if key == "titles" {
                    parts.push("instr(folded,?)>0");
                    args.push(word);
                } else if !archive && word.chars().count() >= 3 {
                    parts.push("seq IN(SELECT rowid FROM note_search WHERE body GLOB ?)");
                    args.push(pattern(&word));
                } else if !archive {
                    parts.push("seq IN(SELECT rowid FROM note_search WHERE instr(body,?)>0)");
                    args.push(word);
                }
            }
            if parts.is_empty() {
                cond.push_str(" AND 0");
            } else {
                cond.push_str(&format!(" AND ({})", parts.join(" OR ")));
            }
        }
    }
    let now = Utc::now().timestamp_millis();
    let mut deadline_sets = serde_json::from_value::<Vec<Vec<String>>>(
        f.get("deadlineSets").cloned().unwrap_or_else(|| json!([])),
    )?;
    if let Some(single) = f["deadline"].as_str() {
        deadline_sets.push(vec![single.to_owned()]);
    }
    for set in deadline_sets {
        let mut choices = Vec::new();
        for choice in &set {
            let filter = choice.as_str();
            if filter == "unlimited" {
                choices.push("EXISTS(SELECT 1 FROM note_tags t JOIN group_members m USING(tag) JOIN tag_groups USING(group_key)
                  WHERE t.note=n.id AND kind='temporal' AND NOT EXISTS(SELECT 1 FROM note_deadlines d WHERE d.note=t.note AND d.tag=t.tag)
                  AND NOT EXISTS(SELECT 1 FROM note_sessions s WHERE s.note=t.note AND s.tag=t.tag AND current=1))".to_string());
                continue;
            }
            if matches!(filter, "running" | "stopped") {
                let op = if filter == "running" {
                    "IS NULL"
                } else {
                    "IS NOT NULL"
                };
                choices.push(format!("EXISTS(SELECT 1 FROM note_sessions WHERE note=n.id AND current=1 AND ended {op})"));
                continue;
            }
            let condition = match filter {
                "completed" => "completed_at IS NOT NULL",
                "open" => "completed_at IS NULL",
                "overdue" => {
                    args.push(now.to_string());
                    "completed_at IS NULL AND due_at<=?"
                }
                "soon" => {
                    args.extend([now.to_string(), (now + 86_400_000).to_string()]);
                    "completed_at IS NULL AND due_at>? AND due_at<=?"
                }
                _ => return Err("Unknown deadline filter".into()),
            };
            choices.push(format!(
                "EXISTS(SELECT 1 FROM note_deadlines WHERE note=n.id AND ({condition}))"
            ));
        }
        if choices.is_empty() {
            return Err("Empty deadline filter".into());
        }
        cond.push_str(&format!(" AND ({})", choices.join(" OR ")));
    }
    for (col, field, op) in [
        ("created", "createdFrom", ">="),
        ("created", "createdTo", "<="),
        ("updated", "updatedFrom", ">="),
        ("updated", "updatedTo", "<="),
    ] {
        if let Some(day) = f[field].as_str().filter(|x| !x.is_empty()) {
            cond.push_str(&format!(" AND date({col},'localtime'){op}?"));
            args.push(day.into())
        }
    }
    if let Some(to) = q["linksTo"].as_str() {
        cond.push_str(" AND id IN(SELECT source FROM note_links WHERE target=?)");
        args.push(to.into())
    }
    for word in folded(q["query"].as_str().unwrap_or("")).split_whitespace() {
        let body = if word.chars().count() < 3 {
            "instr(body,?)>0"
        } else {
            "body GLOB ?"
        };
        let mut conditions = Vec::new();
        if archive || f["field"] != "body" {
            conditions.push("instr(folded,?)>0".to_string());
            args.push(word.into());
        }
        if !archive && f["field"] != "title" {
            conditions.push(format!(
                "seq IN(SELECT rowid FROM note_search WHERE {body})"
            ));
            args.push(if body.starts_with("instr") {
                word.into()
            } else {
                pattern(word)
            });
        }
        cond.push_str(&format!(" AND ({})", conditions.join(" OR ")));
    }
    let (col, key, asc) = if q["sort"] == "title" {
        ("folded", "title", true)
    } else if archive {
        ("archived", "archivedAt", false)
    } else if q["sort"] == "updated" {
        ("updated", "updatedAt", false)
    } else {
        ("created", "createdAt", false)
    };
    let order = if archive && !asc {
        "archived DESC,id DESC".into()
    } else if asc {
        "pinned DESC,folded,id".into()
    } else {
        format!("pinned DESC,{col} DESC,id DESC")
    };
    if q["idsOnly"] == true {
        let mut stmt = c.prepare(&format!(
            "SELECT id FROM notes n WHERE {cond} ORDER BY {order}"
        ))?;
        let ids = stmt
            .query_map(params_from_iter(&args), |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        return Ok(json!(ids));
    }
    let total: i64 = c.query_row(
        &format!("SELECT count(*) FROM notes n WHERE {cond}"),
        params_from_iter(&args),
        |r| r.get(0),
    )?;
    let mut offset = q["offset"].as_u64().unwrap_or(0);
    let mut index = None;
    if let Some(id) = q["locate"].as_str() {
        let sql=format!("SELECT pos FROM (SELECT id,row_number() OVER(ORDER BY {order})-1 pos FROM notes n WHERE {cond}) WHERE id=?");
        args.push(id.into());
        index = c
            .query_row(&sql, params_from_iter(&args), |r| r.get::<_, u64>(0))
            .optional()?;
        args.pop();
        offset = index.unwrap_or(0) / 100 * 100;
    }
    let mut skip = offset;
    let after = &q["after"];
    if let Some(id) = after["id"].as_str() {
        let val = string(&after[key])?;
        if !asc {
            if archive {
                cond.push_str(" AND (archived,id)<(?,?)");
            } else {
                cond.push_str(&format!(" AND (pinned,{col},id)<(CAST(? AS INTEGER),?,?)"));
                args.push(if after["pinned"] == true { "1" } else { "0" }.into())
            }
            args.extend([val.into(), id.into()]);
            skip = 0;
        } else {
            cond.push_str(" AND (pinned<CAST(? AS INTEGER) OR (pinned=CAST(? AS INTEGER) AND (folded,id)>(?,?)))");
            let b = if after["pinned"] == true { "1" } else { "0" };
            args.extend([b.into(), b.into(), folded(val), id.into()]);
            skip = 0;
        }
    }
    let mut stmt = c.prepare(&format!(
        "{SELECT} WHERE {cond} ORDER BY {order} LIMIT 100 OFFSET {skip}"
    ))?;
    let mut items = stmt
        .query_map(params_from_iter(&args), row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    groups::load(c, &mut items)?;
    Ok(json!({"items":items,"offset":offset,"total":total,"index":index}))
}

pub(super) fn quick(c: &Connection, r: &Value) -> Result<Value> {
    let term = folded(string(&r["term"])?.trim());
    let recent = ids(r)?;
    let mut stmt = c.prepare(
        "SELECT id,folder,title,folded FROM notes WHERE archived IS NULL ORDER BY updated DESC,id",
    )?;
    let mut rows = stmt.query([])?;
    let mut best = Vec::new();
    while let Some(row) = rows.next()? {
        let title = row.get_ref(3)?.as_str()?;
        let rank = if term.is_empty() || title == term {
            0
        } else if title.starts_with(&term) {
            1
        } else if title.contains(&term) {
            2
        } else {
            let mut chars = title.chars();
            if !term
                .chars()
                .filter(|c| !c.is_whitespace())
                .all(|c| chars.any(|x| x == c))
            {
                continue;
            }
            3
        };
        let id = row.get_ref(0)?.as_str()?;
        let score = (
            rank,
            recent.iter().position(|k| k == id).unwrap_or(usize::MAX),
        );
        let i = best.partition_point(|(s, _)| *s <= score);
        if i < 40 {
            best.insert(i,(score,json!({"id":id,"folderId":row.get::<_,String>(1)?,"title":row.get::<_,String>(2)?})));
            best.truncate(40);
        }
    }
    Ok(Value::Array(best.into_iter().map(|(_, n)| n).collect()))
}

pub(super) fn excerpt(c: &Connection, r: &Value) -> Result<Value> {
    let mut d = Derived::default();
    derive(&document(c, string(&r["id"])?)?, &mut d, 0)?;
    let text = folded(&d.text);
    let needle = folded(string(&r["term"])?);
    let start = text
        .find(&needle)
        .map_or(0, |i| text[..i].chars().count().saturating_sub(35));
    let mut pos = 0;
    let excerpt: String = d
        .text
        .chars()
        .skip_while(|ch| {
            if pos >= start {
                return false;
            }
            if !matches!(ch, '\u{300}'..='\u{36f}') {
                pos += 1;
            }
            true
        })
        .take(160)
        .collect();
    Ok(json!(excerpt))
}
