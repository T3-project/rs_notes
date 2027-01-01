use super::*;

pub(super) const SCHEMA: &str = include_str!("../progress.sql");
pub(super) fn exists(c: &Connection) -> Result<bool> {
    Ok(
        c.prepare_cached(
            "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='note_sessions'",
        )?
        .exists([])?,
    )
}

// System identities are outside the UUID namespace used by user-created tags.
// Internal keys cannot collide with user-visible names, including Draft and Done.
pub(super) fn install(c: &Connection) -> Result<()> {
    let first = !exists(c)?;
    c.execute_batch(SCHEMA)?;
    if first {
        c.execute_batch("
        INSERT INTO tags VALUES
        ('builtin:time','No deadline',char(1)||'time',5,NULL),
        ('builtin:todo','Todo',char(1)||'todo',5,NULL),
        ('builtin:done','Done',char(1)||'done',3,NULL),
        ('builtin:draft','Draft',char(1)||'draft',6,NULL);
        INSERT INTO tag_details VALUES
        ('builtin:time',char(1)||'time',''),('builtin:todo',char(1)||'state',''),
        ('builtin:done',char(1)||'state',''),('builtin:draft',char(1)||'category','');
        INSERT INTO tag_groups VALUES(char(1)||'time','temporal',0),(char(1)||'state','dynamic',0);
        INSERT INTO group_members VALUES
        ('builtin:time',char(1)||'time',0),('builtin:todo',char(1)||'state',0),('builtin:done',char(1)||'state',1);
        ")?;
        repair(c)?;
    }
    Ok(())
}

pub(super) fn normalize(c: &Connection, note: Option<&str>) -> Result<()> {
    for (kind, tag) in [
        ("temporal", "builtin:time"),
        ("dynamic", "builtin:todo"),
        ("static", "builtin:draft"),
    ] {
        let scope = if note.is_some() {
            "n.id=?1"
        } else {
            "?1 IS NULL"
        };
        let predicate="SELECT 1 FROM note_tags t LEFT JOIN group_members m ON m.tag=t.tag LEFT JOIN tag_groups g USING(group_key)
        WHERE t.note=n.id AND coalesce(g.kind,'static')=?2";
        c.prepare_cached(&format!(
            "DELETE FROM note_tags WHERE tag=?3 AND note IN
          (SELECT n.id FROM notes n WHERE {scope} AND EXISTS({predicate} AND t.tag<>?3)
           AND NOT EXISTS(SELECT 1 FROM note_deadlines WHERE note=n.id AND tag=?3)
           AND NOT EXISTS(SELECT 1 FROM note_sessions WHERE note=n.id AND tag=?3))"
        ))?
        .execute(params![note, kind, tag])?;
        c.prepare_cached(&format!(
            "INSERT INTO note_tags SELECT n.id,?3,
          coalesce((SELECT max(position)+1 FROM note_tags WHERE note=n.id),0) FROM notes n
          WHERE {scope} AND NOT EXISTS({predicate})"
        ))?
        .execute(params![note, kind, tag])?;
    }
    Ok(())
}
pub(super) fn repair(c: &Connection) -> Result<()> {
    c.execute_batch("
    DELETE FROM cycle_options WHERE group_key NOT IN(SELECT group_key FROM tag_groups WHERE kind='dynamic');
    DELETE FROM note_sprints WHERE group_key NOT IN(SELECT group_key FROM tag_groups WHERE kind='dynamic');
    UPDATE tag_groups SET cycle=0 WHERE cycle=1 AND (SELECT count(*) FROM group_members m WHERE m.group_key=tag_groups.group_key)<2;
    UPDATE cycle_options SET restart=NULL WHERE NOT EXISTS(SELECT 1 FROM group_members m
      WHERE m.group_key=cycle_options.group_key AND m.tag=restart AND m.position <
       (SELECT max(position) FROM group_members WHERE group_key=m.group_key));
    ")?;
    verify(c)?;
    normalize(c, None)
}
pub(super) fn verify(c: &Connection) -> Result<()> {
    if c.prepare("SELECT 1 FROM note_sessions s WHERE NOT EXISTS(SELECT 1 FROM group_members m JOIN tag_groups USING(group_key)
        WHERE m.tag=s.tag AND kind='temporal') OR (current AND EXISTS(SELECT 1 FROM note_deadlines d WHERE s.note=d.note AND s.tag=d.tag))")?.exists([])? {
        return Err("A timer still uses this group".into())
    }
    Ok(())
}

// Validate the complete archive before replacing a library. Keep this scan off
// the normal summary and catalog paths, which do not need marker payloads.
pub(super) fn verify_archive(c: &Connection) -> Result<()> {
    verify(c)?;
    let count: i64 = c.query_row(
        "SELECT count(*) FROM tags JOIN tag_details ON tags.id=tag_details.tag
         WHERE (id='builtin:time' AND group_name=char(1)||'time')
            OR (id IN ('builtin:todo','builtin:done') AND group_name=char(1)||'state')
            OR (id='builtin:draft' AND group_name=char(1)||'category')",
        [],
        |row| row.get(0),
    )?;
    if count != 4
        || !groups::is_kind(c, "builtin:time", "temporal")?
        || !groups::is_kind(c, "builtin:todo", "dynamic")?
        || !groups::is_kind(c, "builtin:done", "dynamic")?
    {
        return Err("Invalid system tags".into());
    }
    let mut stmt = c.prepare("SELECT started,markers FROM note_sessions")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let start: i64 = row.get(0)?;
        let markers: Vec<Marker> = serde_json::from_str(&row.get::<_, String>(1)?)?;
        if markers.iter().any(|m| {
            m.at < start || m.name.chars().count() > 500 || Uuid::parse_str(&m.id).is_err()
        }) {
            return Err("Invalid milestone".into());
        }
    }
    Ok(())
}

pub(super) fn advance(c: &Connection, note: &str, r: &Value) -> Result<()> {
    let tag = string(&r["tag"])?;
    if !c.prepare_cached("SELECT 1 FROM note_tags JOIN notes ON id=note WHERE note=? AND tag=? AND archived IS NULL")?.exists([note,tag])? {
        return Err("State changed".into())
    }
    let p = groups::policies(c)?
        .into_iter()
        .find(|g| g.kind == "dynamic" && g.order.iter().any(|id| id == tag))
        .ok_or("Unknown state")?;
    if r["op"] == "resetSprints" {
        c.execute(
            "DELETE FROM note_sprints WHERE note=? AND group_key=?",
            params![note, p.key],
        )?;
        return Ok(());
    }
    let index = p
        .order
        .iter()
        .position(|id| id == tag)
        .ok_or("Missing state")?;
    let next = if let Some(id) = p.order.get(index + 1) {
        id
    } else {
        if !p.cycle || p.order.len() < 2 {
            return Err("No next state".into());
        }
        if p.count_sprints {
            c.execute("INSERT INTO note_sprints VALUES(?,?,1) ON CONFLICT(note,group_key) DO UPDATE SET rounds=rounds+1",params![note,p.key])?;
        }
        p.cycle_start_tag_id.as_ref().unwrap_or(&p.order[0])
    };
    groups::assign(c, note, &json!({"remove":tag,"add":next}))
}

#[derive(Serialize, Deserialize)]
struct Marker {
    id: String,
    at: i64,
    name: String,
}
#[derive(Serialize, Deserialize)]
struct Session {
    tag: String,
    started: i64,
    ended: Option<i64>,
    current: bool,
    markers: Vec<Marker>,
}
#[derive(Serialize, Deserialize, Default)]
struct Snapshot {
    sessions: Vec<Session>,
    sprints: HashMap<String, i64>,
}

fn sessions(c: &Connection, note: &str, tag: Option<&str>) -> Result<Vec<Session>> {
    let mut stmt=c.prepare_cached("SELECT tag,started,ended,current,markers FROM note_sessions WHERE note=?1 AND (?2 IS NULL OR tag=?2) ORDER BY started DESC")?;
    let mut rows = stmt.query(params![note, tag])?;
    let mut result = vec![];
    while let Some(row) = rows.next()? {
        result.push(Session {
            tag: row.get(0)?,
            started: row.get(1)?,
            ended: row.get(2)?,
            current: row.get(3)?,
            markers: serde_json::from_str(&row.get::<_, String>(4)?)?,
        });
    }
    Ok(result)
}
pub(super) fn history(c: &Connection, r: &Value) -> Result<Value> {
    Ok(json!(sessions(
        c,
        string(&r["id"])?,
        Some(string(&r["tag"])?)
    )?))
}
pub(super) fn snapshot(c: &Connection, n: &Note) -> Result<Value> {
    if !exists(c)? {
        return Ok(Value::Null);
    }
    Ok(json!(Snapshot {
        sessions: sessions(c, &n.id, None)?,
        sprints: n.sprints.clone()
    }))
}
pub(super) fn restore(
    c: &Connection,
    n: &Note,
    data: &Value,
    mapping: Option<&HashMap<String, String>>,
) -> Result<()> {
    if data.is_null() {
        return Ok(());
    }
    let snap: Snapshot = serde_json::from_value(data.clone())?;
    for s in snap.sessions {
        let tag = mapping.and_then(|map| map.get(&s.tag)).unwrap_or(&s.tag);
        if n.tag_ids.contains(tag) && groups::is_kind(c, tag, "temporal")? {
            // Normalization may have removed the default time tag before its history was available.
            c.execute("INSERT OR IGNORE INTO note_tags SELECT ?1,?2,coalesce(max(position)+1,0) FROM note_tags WHERE note=?1",params![n.id,tag])?;
            c.execute(
                "INSERT INTO note_sessions VALUES(?,?,?,?,?,?)",
                params![
                    n.id,
                    tag,
                    s.started,
                    s.ended,
                    s.current,
                    serde_json::to_string(&s.markers)?
                ],
            )?;
        } else if mapping.is_some() {
            return Err("The local tag cannot store imported timer history".into());
        }
    }
    for (group, count) in snap.sprints {
        let written=c.execute("INSERT INTO note_sprints SELECT ?1,group_key,?3 FROM tag_groups WHERE group_key=?2 AND kind='dynamic'",params![n.id,group,count])?;
        if written == 0 && mapping.is_some() {
            return Err("The local group cannot store imported sprints".into());
        }
    }
    Ok(())
}
pub(super) fn hide(c: &Connection, note: &str, tag: &str) -> Result<()> {
    if c.prepare_cached("SELECT 1 FROM note_sessions WHERE note=? AND tag=? AND ended IS NULL")?
        .exists([note, tag])?
    {
        return Err("Stop the timer first".into());
    }
    c.execute(
        "UPDATE note_sessions SET current=0 WHERE note=? AND tag=? AND current=1",
        params![note, tag],
    )?;
    Ok(())
}
pub(super) fn timer(c: &Connection, note: &str, r: &Value) -> Result<()> {
    let tag = string(&r["tag"])?;
    if !groups::is_kind(c,tag,"temporal")? || !c.prepare_cached("SELECT 1 FROM note_tags JOIN notes ON id=note WHERE note=? AND tag=? AND archived IS NULL")?.exists([note,tag])? {
        return Err("Timer unavailable".into())
    }
    let now = Utc::now().timestamp_millis();
    match string(&r["action"])? {
        "start"=>{
            hide(c,note,tag)?;
            c.execute("DELETE FROM note_deadlines WHERE note=? AND tag=?",params![note,tag])?;
            c.execute("INSERT INTO note_sessions SELECT ?1,?2,max(?3,coalesce(max(started)+1,?3)),NULL,1,'[]'
                 FROM note_sessions WHERE note=?1 AND tag=?2",params![note,tag,now])?;
        }
        "stop"=>{
            if c.execute("UPDATE note_sessions SET ended=max(started,?1) WHERE note=?2 AND tag=?3 AND started=?4 AND ended IS NULL",params![now,note,tag,r["started"].as_i64()])?!=1 {return Err("Timer changed".into())}
        }
        action @ ("mark"|"rename"|"remove")=>{
            let started=r["started"].as_i64().ok_or("Missing session")?;
            let (ended,json):(Option<i64>,String)=c.query_row("SELECT ended,markers FROM note_sessions WHERE note=? AND tag=? AND started=?",params![note,tag,started],|row|Ok((row.get(0)?,row.get(1)?)))?;
            let mut markers:Vec<Marker>=serde_json::from_str(&json)?;
            let name=r["name"].as_str().unwrap_or("").trim().to_string();
            if name.chars().count()>500 {return Err("Milestone too long".into())}
            if action=="mark" {
                if ended.is_some(){return Err("Timer stopped".into())}
                markers.push(Marker{id:uuid(),at:now.max(started),name});
            } else {
                let index=markers.iter().position(|m|r["marker"]==m.id).ok_or("Missing milestone")?;
                if action=="rename"{markers[index].name=name}else{markers.remove(index);}
            }
            c.execute("UPDATE note_sessions SET markers=? WHERE note=? AND tag=? AND started=?",params![serde_json::to_string(&markers)?,note,tag,started])?;
        }
        _=>return Err("Unknown timer action".into())
    }
    Ok(())
}
pub(super) fn load(c: &Connection, notes: &mut [Note]) -> Result<()> {
    if notes.is_empty() || !exists(c)? {
        return Ok(());
    }
    let mut rows = notes
        .iter_mut()
        .map(|n| (n.id.clone(), n))
        .collect::<HashMap<_, _>>();
    let ids = serde_json::to_string(&rows.keys().collect::<Vec<_>>())?;
    let mut stmt=c.prepare_cached("SELECT note,tag,started,ended FROM note_sessions WHERE current=1 AND note IN (SELECT value FROM json_each(?))")?;
    let mut timers = stmt.query([&ids])?;
    while let Some(r) = timers.next()? {
        if let Some(n) = rows.get_mut(&r.get::<_, String>(0)?) {
            n.timers.insert(
                r.get(1)?,
                json!({"started":r.get::<_,i64>(2)?,"ended":r.get::<_,Option<i64>>(3)?}),
            );
        }
    }
    let mut stmt=c.prepare_cached("SELECT note,group_key,rounds FROM note_sprints WHERE note IN (SELECT value FROM json_each(?))")?;
    let mut counts = stmt.query([&ids])?;
    while let Some(r) = counts.next()? {
        if let Some(n) = rows.get_mut(&r.get::<_, String>(0)?) {
            n.sprints.insert(r.get(1)?, r.get(2)?);
        }
    }
    Ok(())
}
