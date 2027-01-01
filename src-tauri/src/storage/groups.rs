use super::*;

pub(super) const SCHEMA: &str = include_str!("../tag_groups.sql");

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(super) struct Deadline {
    due_at: i64,
    mode: String,
    pub finish_tag: Option<String>,
    completed_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(super) struct Policy {
    #[serde(default)]
    pub cycle_start_tag_id: Option<String>,
    #[serde(default)]
    pub count_sprints: bool,
    #[serde(default)]
    pub key: String,
    pub kind: String,
    #[serde(default)]
    pub cycle: bool,
    #[serde(default)]
    pub order: Vec<String>,
}

pub(super) fn exists(c: &Connection) -> Result<bool> {
    Ok(
        c.prepare_cached("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tag_groups'")?
            .exists([])?,
    )
}

pub(super) fn policies(c: &Connection) -> Result<Vec<Policy>> {
    let mut stmt=c.prepare(if progress::exists(c)? {
        "SELECT group_key,kind,cycle,restart,coalesce(count_sprints,0) FROM tag_groups LEFT JOIN cycle_options USING(group_key) ORDER BY group_key LIKE char(1)||'%',group_key"
    } else {"SELECT group_key,kind,cycle,NULL,0 FROM tag_groups ORDER BY group_key"})?;
    let mut members =
        c.prepare("SELECT tag FROM group_members WHERE group_key=? ORDER BY position")?;
    let mut rows = stmt.query([])?;
    let mut result = Vec::new();
    while let Some(row) = rows.next()? {
        let name: String = row.get(0)?;
        let order = members
            .query_map([&name], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        result.push(Policy {
            key: name,
            kind: row.get(1)?,
            cycle: row.get(2)?,
            cycle_start_tag_id: row.get(3)?,
            count_sprints: row.get(4)?,
            order,
        });
    }
    Ok(result)
}

pub(super) fn prune(c: &Connection) -> Result<()> {
    c.execute("DELETE FROM tag_groups WHERE NOT EXISTS(SELECT 1 FROM group_members WHERE group_key=tag_groups.group_key)", [])?;
    Ok(())
}

pub(super) fn members(c: &Connection) -> Result<HashMap<String, Vec<String>>> {
    let mut all = HashMap::<String, Vec<String>>::new();
    let mut stmt = c.prepare("SELECT tag,group_name FROM tag_details JOIN tags ON id=tag WHERE group_name IS NOT NULL ORDER BY tags.rowid")?;
    let mut rows = stmt.query([])?;
    while let Some(r) = rows.next()? {
        all.entry(key(&r.get::<_, String>(1)?))
            .or_default()
            .push(r.get(0)?);
    }
    Ok(all)
}

// Rebuild just the edited group. Preserve the order of existing states and
// append new members omitted by an older client or an incoming transfer.
pub(super) fn configure(
    c: &Connection,
    id: &str,
    name: Option<&str>,
    requested: Option<&Value>,
) -> Result<()> {
    let group = name.map(key).unwrap_or_default();
    c.execute(
        "DELETE FROM group_members WHERE tag=? AND group_key<>?",
        params![id, group],
    )?;
    prune(c)?;
    if !group.is_empty() {
        let previous = policies(c)?.into_iter().find(|p| p.key == group);
        let next = match requested {
            Some(value) => Some(serde_json::from_value::<Policy>(value.clone())?),
            None => previous,
        };
        if let Some(policy) = next {
            c.execute("DELETE FROM tag_groups WHERE group_key=?", [&group])?;
            if policy.kind != "static" {
                c.execute(
                    "INSERT INTO tag_groups VALUES(?,?,?)",
                    params![group, policy.kind, policy.cycle],
                )?;
                if policy.kind == "dynamic" {
                    c.execute(
                        "INSERT OR REPLACE INTO cycle_options VALUES(?,?,?)",
                        params![group, policy.cycle_start_tag_id, policy.count_sprints],
                    )?;
                }
                let actual = members(c)?.remove(&group).ok_or("Missing tag group")?;
                let mut remaining = actual.iter().collect::<HashSet<_>>();
                let ordered = policy
                    .order
                    .iter()
                    .chain(&actual)
                    .filter(|id| remaining.remove(id));
                for (i, tag) in ordered.enumerate() {
                    c.execute(
                        "INSERT INTO group_members VALUES(?,?,?)",
                        params![tag, group, i],
                    )?;
                }
            }
        }
    }
    validate(c)
}

pub(super) fn verify(c: &Connection) -> Result<()> {
    let actual = members(c)?;
    for policy in policies(c)? {
        let ids = actual.get(&policy.key).ok_or("Missing tag group")?;
        if ids.len() != policy.order.len() || !ids.iter().all(|id| policy.order.contains(id)) {
            return Err("Invalid tag group membership".into());
        }
    }
    validate(c)
}

fn validate(c: &Connection) -> Result<()> {
    if c.prepare_cached(
        "SELECT 1 FROM group_members m JOIN tag_groups USING(group_key)
        JOIN note_tags nt ON nt.tag=m.tag WHERE kind='dynamic'
        GROUP BY nt.note,group_key HAVING count(*)>1 LIMIT 1",
    )?
    .exists([])?
    {
        return Err("Multiple states in one group".into());
    }
    if c.prepare_cached("SELECT 1 FROM note_deadlines d WHERE
        NOT EXISTS(SELECT 1 FROM group_members JOIN tag_groups USING(group_key) WHERE tag=d.tag AND kind='temporal')
        OR (finish_tag IS NOT NULL AND NOT EXISTS(SELECT 1 FROM group_members JOIN tag_groups USING(group_key)
        WHERE tag=d.finish_tag AND kind='dynamic')) LIMIT 1")?.exists([])? {
        return Err("A deadline still uses this group".into());
    }
    Ok(())
}

pub(super) fn is_kind(c: &Connection, tag: &str, kind: &str) -> Result<bool> {
    Ok(c.prepare_cached(
        "SELECT 1 FROM group_members JOIN tag_groups USING(group_key) WHERE tag=? AND kind=?",
    )?
    .exists([tag, kind])?)
}

fn set(c: &Connection, note: &str, tag: &str, d: &Deadline) -> Result<()> {
    if !is_kind(c, tag, "temporal")? {
        return Err("Expected a temporal tag".into());
    }
    progress::hide(c, note, tag)?;
    if let Some(finish) = &d.finish_tag {
        if !is_kind(c, finish, "dynamic")? {
            return Err("Expected a dynamic state".into());
        }
    }
    c.execute(
        "INSERT OR REPLACE INTO note_deadlines VALUES(?,?,?,?,?,?)",
        params![note, tag, d.due_at, d.mode, d.finish_tag, d.completed_at],
    )?;
    Ok(())
}

fn sync(c: &Connection, note: &str) -> Result<()> {
    c.prepare_cached("UPDATE note_deadlines AS d SET completed_at=CASE WHEN completed_at IS NULL THEN ? ELSE NULL END
        WHERE note=? AND finish_tag IS NOT NULL AND (completed_at IS NOT NULL) <>
        EXISTS(SELECT 1 FROM note_tags WHERE note=d.note AND tag=d.finish_tag)")?
        .execute(params![Utc::now().timestamp_millis(),note])?;
    Ok(())
}

pub(super) fn insert(c: &Connection, n: &Note) -> Result<()> {
    if n.tag_ids.len()>1 && c.prepare_cached("SELECT 1 FROM note_tags JOIN group_members USING(tag)
        JOIN tag_groups USING(group_key) WHERE note=? AND kind='dynamic' GROUP BY group_key HAVING count(*)>1")?.exists([&n.id])? {
        return Err("Multiple states in one group".into());
    }
    for (tag, d) in &n.deadlines {
        set(c, &n.id, tag, d)?;
    }
    if !n.deadlines.is_empty() {
        sync(c, &n.id)?;
    }
    Ok(())
}

pub(super) fn assign(c: &Connection, note: &str, r: &Value) -> Result<()> {
    if !c
        .prepare_cached("SELECT 1 FROM notes WHERE id=? AND archived IS NULL")?
        .exists([note])?
    {
        return Ok(());
    }
    let remove = r["remove"].as_str();
    let add = r["add"].as_str();
    let mut pos: Option<i64> = c
        .prepare_cached("SELECT position FROM note_tags WHERE note=? AND tag=?")?
        .query_row(params![note, remove], |r| r.get(0))
        .optional()?;
    if remove != add {
        if let Some(tag) = remove {
            progress::hide(c, note, tag)?;
        }
        c.prepare_cached("DELETE FROM note_tags WHERE note=? AND tag=?")?
            .execute(params![note, remove])?;
    }
    if let Some(tag) = add {
        let other: Option<(String, i64)> = c
            .prepare_cached(
                "SELECT nt.tag,nt.position FROM group_members target
            JOIN tag_groups USING(group_key) JOIN group_members old USING(group_key)
            JOIN note_tags nt ON nt.tag=old.tag
            WHERE target.tag=? AND kind='dynamic' AND nt.note=? AND nt.tag<>target.tag",
            )?
            .query_row([tag, note], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        if let Some((old, previous)) = other {
            c.prepare_cached("DELETE FROM note_tags WHERE note=? AND tag=?")?
                .execute(params![note, old])?;
            pos = pos.or(Some(previous));
        }
        c.prepare_cached("INSERT OR IGNORE INTO note_tags VALUES(?1,?2,coalesce(?3,(SELECT coalesce(max(position),-1)+1 FROM note_tags WHERE note=?1)))")?
            .execute(params![note,tag,pos])?;
        if r["startTimer"] == true {
            progress::timer(c, note, &json!({"tag":tag,"action":"start"}))?;
        }
        if r["unlimited"] == true {
            progress::hide(c, note, tag)?;
            c.execute(
                "DELETE FROM note_deadlines WHERE note=? AND tag=?",
                params![note, tag],
            )?;
        }
        if let Some(value) = r.get("deadline") {
            set(c, note, tag, &serde_json::from_value(value.clone())?)?;
        }
    }
    progress::normalize(c, Some(note))?;
    sync(c, note)
}

pub(super) fn load(c: &Connection, notes: &mut [Note]) -> Result<()> {
    progress::load(c, notes)?;
    let mut by_id: HashMap<_, _> = notes
        .iter_mut()
        .filter(|n| !n.tag_ids.is_empty())
        .map(|n| (n.id.as_str(), &mut n.deadlines))
        .collect();
    if by_id.is_empty() {
        return Ok(());
    }
    let ids = serde_json::to_string(&by_id.keys().collect::<Vec<_>>())?;
    let mut stmt=c.prepare_cached("SELECT note,tag,due_at,mode,finish_tag,completed_at FROM note_deadlines WHERE note IN (SELECT value FROM json_each(?))")?;
    let mut rows = stmt.query([ids])?;
    while let Some(r) = rows.next()? {
        if let Some(values) = by_id.get_mut(r.get::<_, String>(0)?.as_str()) {
            values.insert(
                r.get(1)?,
                Deadline {
                    due_at: r.get(2)?,
                    mode: r.get(3)?,
                    finish_tag: r.get(4)?,
                    completed_at: r.get(5)?,
                },
            );
        }
    }
    Ok(())
}
