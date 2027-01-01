use super::*;
use rusqlite::backup::Backup;
use std::time::Duration;
pub(super) fn relink(v: &mut Value, map: &mut HashMap<String, String>, external: bool) {
    if v["type"] == "noteLink" {
        if let Some(id) = v["attrs"]["id"].as_str() {
            let next = if external {
                Some(map.entry(id.into()).or_insert_with(uuid).clone())
            } else {
                map.get(id).cloned()
            };
            if let Some(next) = next {
                v["attrs"]["id"] = json!(next);
            }
        }
    }
    if let Some(nodes) = v.get_mut("content").and_then(Value::as_array_mut) {
        for node in nodes {
            relink(node, map, external)
        }
    }
}
fn has_details(c: &Connection) -> Result<bool> {
    Ok(
        c.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tag_details'")?
            .exists([])?,
    )
}
// A selected note needs its workflow choices, including a completion state
// that may not be assigned yet. Never import another note or its deadlines.
fn copy_tags(
    src: &Connection,
    tx: &Connection,
    ids: &[String],
    fresh: bool,
    details: bool,
) -> Result<HashMap<String, String>> {
    let mut mapping = HashMap::new();
    let local = groups::members(tx)?;
    let typed = groups::exists(src)?;
    let tracking = progress::exists(src)?;
    let mut query =
        String::from("SELECT tag FROM note_tags WHERE note IN (SELECT value FROM json_each(?1))");
    if typed {
        query.push_str(" UNION SELECT finish_tag FROM note_deadlines WHERE finish_tag IS NOT NULL AND note IN (SELECT value FROM json_each(?1))");
    }
    // A detached workflow can still have a saved counter for this note.
    if tracking {
        query.push_str(
            " UNION SELECT tag FROM group_members JOIN note_sprints USING(group_key)
                        WHERE note IN (SELECT value FROM json_each(?1))",
        );
    }
    let mut stmt = src.prepare(&format!(
        "SELECT id FROM tags WHERE id IN ({query}) ORDER BY rowid"
    ))?;
    let mut needed = stmt
        .query_map([serde_json::to_string(ids)?], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut policies = Vec::new();
    if typed {
        for policy in groups::policies(src)? {
            if policy.order.iter().any(|id| needed.contains(id)) {
                if policy.kind == "dynamic" {
                    for id in &policy.order {
                        if !needed.contains(id) {
                            needed.push(id.clone());
                        }
                    }
                }
                policies.push(policy);
            }
        }
    }
    for tag in &needed {
        if matches!(
            tag.as_str(),
            "builtin:time" | "builtin:todo" | "builtin:done" | "builtin:draft"
        ) && tracking
        {
            mapping.insert(tag.clone(), tag.clone());
            continue;
        }
        let (label, color, shade): (String, i32, Option<i32>) =
            src.query_row("SELECT name,color,shade FROM tags WHERE id=?", [tag], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?;
        named(&label, false)?;
        let new = if fresh { uuid() } else { tag.clone() };
        let inserted = tx.execute(
            "INSERT INTO tags VALUES(?,?,?,?,?) ON CONFLICT(name_key) DO NOTHING",
            params![new, label, key(&label), color, shade],
        )?;
        // Keep existing local details when imported names match.
        if inserted == 1 && details {
            let data: Option<(Option<String>, String)> = src
                .query_row(
                    "SELECT group_name,description FROM tag_details WHERE tag=?",
                    [tag],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if let Some((group, text)) = data {
                set_tag_details(tx, &new, group.as_deref(), &text)?;
            }
        }
        let target: String =
            tx.query_row("SELECT id FROM tags WHERE name_key=?", [key(&label)], |r| {
                r.get(0)
            })?;
        mapping.insert(tag.clone(), target);
    }
    // A pre-existing local group retains its type and order.
    let actual = groups::members(tx)?;
    let existing = groups::policies(tx)?;
    for (name, ids) in actual {
        if local.get(&name) == Some(&ids) {
            continue;
        }
        let policy = if local.contains_key(&name) {
            existing.iter().find(|p| p.key == name).cloned()
        } else {
            policies
                .iter()
                .find(|p| p.key == name)
                .cloned()
                .map(|mut p| {
                    p.cycle_start_tag_id = p
                        .cycle_start_tag_id
                        .and_then(|id| mapping.get(&id).cloned());
                    p.order = p
                        .order
                        .iter()
                        .filter_map(|id| mapping.get(id).cloned())
                        .collect();
                    p
                })
        };
        if let Some(policy) = policy {
            groups::configure(tx, &ids[0], Some(&name), Some(&json!(policy)))?;
        }
    }
    Ok(mapping)
}
fn copy_selection(
    src: &Connection,
    dst: &mut Connection,
    ids: &[String],
    fresh: bool,
) -> Result<()> {
    let details = has_details(src)?;
    let tx = dst.transaction()?;
    let tag_map = copy_tags(src, &tx, ids, fresh, details)?;
    let mut map = HashMap::new();
    for id in ids {
        map.insert(id.clone(), if fresh { uuid() } else { id.clone() });
    }
    for id in ids {
        let mut n = query::get(src, id)?;
        let snapshot = progress::snapshot(src, &n)?;
        let name: String =
            src.query_row("SELECT name FROM folders WHERE id=?", [&n.folder_id], |r| {
                r.get(0)
            })?;
        named(&name, true)?;
        let folder = if fresh { uuid() } else { n.folder_id.clone() };
        let inserted = tx.execute(
            "INSERT INTO folders VALUES(?,?,?) ON CONFLICT(name_key) DO NOTHING",
            params![folder, name, key(&name)],
        )?;
        if details && (inserted == 1 || (!fresh && folder == QUICK)) {
            let text: Option<String> = src
                .query_row(
                    "SELECT description FROM folder_descriptions WHERE folder=?",
                    [&n.folder_id],
                    |r| r.get(0),
                )
                .optional()?;
            if let Some(text) = text {
                set_folder_description(&tx, &folder, &text)?;
            }
        }
        n.folder_id = tx.query_row(
            "SELECT id FROM folders WHERE name_key=?",
            [key(&name)],
            |r| r.get(0),
        )?;
        for tag in &mut n.tag_ids {
            *tag = tag_map.get(tag).ok_or("Missing tag")?.clone();
        }
        let mut deadlines = HashMap::new();
        for (tag, mut deadline) in n.deadlines {
            if let Some(finish) = &mut deadline.finish_tag {
                *finish = tag_map.get(finish).ok_or("Missing state")?.clone();
            }
            deadlines.insert(
                tag_map.get(&tag).ok_or("Missing deadline")?.clone(),
                deadline,
            );
        }
        n.deadlines = deadlines;
        n.id = map[id].clone();
        fn hide_paths(doc: &mut Value) {
            if doc["type"] == "fileLink" {
                let label = doc["attrs"]["label"].clone();
                doc["attrs"] = json!({"id":"","label":label});
            }
            if let Some(children) = doc.get_mut("content").and_then(Value::as_array_mut) {
                for child in children {
                    hide_paths(child);
                }
            }
        }
        hide_paths(&mut n.content);
        relink(&mut n.content, &mut map, fresh);
        let mut d = Derived::default();
        derive(&n.content, &mut d, 0)?;
        for k in d.assets {
            if !tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM assets WHERE key=?)",
                [&k],
                |r| r.get::<_, bool>(0),
            )? {
                store_image(&tx, &image(src, &k)?)?;
            }
        }
        save(&tx, &n, true)?;
        progress::restore(&tx, &n, &snapshot, Some(&tag_map))?;
    }
    progress::repair(&tx)?;
    tx.commit()?;
    Ok(())
}
fn verify(c: &Connection, kind: &str) -> Result<()> {
    check_header(c, kind)?;
    let ok: String = c.query_row("PRAGMA integrity_check(1)", [], |r| r.get(0))?;
    if ok != "ok" || c.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err("Damaged library".into());
    }
    let expected = Connection::open_in_memory()?;
    expected.execute_batch(include_str!("../schema.sql"))?;
    // Check the complete schema before reading optional metadata.
    let details = has_details(c)?;
    if details {
        expected.execute_batch(DETAILS)?;
    }
    let typed = groups::exists(c)?;
    if typed {
        expected.execute_batch(groups::SCHEMA)?;
    }
    let tracking = progress::exists(c)?;
    if tracking {
        expected.execute_batch(progress::SCHEMA)?;
    }
    let upgraded = workspace::exists(c)?;
    if upgraded {
        expected.execute_batch(workspace::SCHEMA)?;
        if workspace::has_meta(c)? {
            expected.execute_batch(workspace::TEMPLATE_META)?;
        }
    }
    let has_plans = planner::exists(c)?;
    if has_plans {
        expected.execute_batch(planner::SCHEMA)?;
    }
    let schema = |db: &Connection| -> Result<Vec<String>> {
        let mut stmt=db.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY name")?;
        let rows = stmt.query_map([], |r| r.get(0))?;
        Ok(rows.collect::<rusqlite::Result<Vec<String>>>()?)
    };
    if schema(c)? != schema(&expected)? {
        return Err("Unexpected schema".into());
    }
    if tracking {
        progress::verify_archive(c)?;
    }
    if typed {
        if details {
            groups::verify(c)?;
        } else if !groups::policies(c)?.is_empty()
            || c.prepare("SELECT 1 FROM note_deadlines")?.exists([])?
        {
            return Err("Missing tag metadata".into());
        }
    }
    if upgraded {
        workspace::verify(c, kind)?;
    }
    if details {
        let mut groups =
            c.prepare("SELECT DISTINCT group_name FROM tag_details WHERE group_name IS NOT NULL")?;
        for name in groups.query_map([], |r| r.get::<_, String>(0))? {
            let name = name?;
            if !tracking || !matches!(name.as_str(), "\u{1}time" | "\u{1}state" | "\u{1}category") {
                named(&name, false)?;
            }
        }
        let mut descriptions = c.prepare("SELECT description FROM tag_details UNION ALL SELECT description FROM folder_descriptions")?;
        for text in descriptions.query_map([], |r| r.get::<_, String>(0))? {
            validate_description(&text?)?;
        }
    }
    let mut stmt = c.prepare("SELECT id FROM notes")?;
    for id in stmt.query_map([], |r| r.get::<_, String>(0))? {
        let id = id?;
        Uuid::parse_str(&id)?;
        let n = query::get(c, &id)?;
        if n.content["type"] != "doc" || n.title.chars().count() > 1000 {
            return Err("Invalid document".into());
        }
        let mut d = Derived::default();
        derive(&n.content, &mut d, 0)?;
        if has_plans {
            d.tasks.verify(c, &id)?;
        }
        for k in d.assets {
            if !c
                .prepare_cached("SELECT 1 FROM note_assets WHERE note=? AND asset=?")?
                .exists(params![id, k])?
            {
                return Err("Missing image reference".into());
            }
        }
    }
    let mut stmt = c.prepare("SELECT key FROM assets")?;
    for k in stmt.query_map([], |r| r.get::<_, String>(0))? {
        image(c, &k?)?;
    }
    Ok(())
}
pub fn export(c: &Connection, path: &Path, selected: Option<&[String]>) -> Result<()> {
    let temp = tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid folder")?)?;
    let kind = if let Some(ids) = selected {
        let mut dest = create(temp.path(), "transfer")?;
        copy_selection(c, &mut dest, ids, false)?;
        "transfer"
    } else {
        c.backup("main", temp.path(), None)?;
        let dest = open(temp.path(), false)?;
        if workspace::exists(&dest)? {
            dest.execute_batch("DELETE FROM local_files WHERE id NOT IN(SELECT file FROM file_uses);
                DELETE FROM assets WHERE key NOT IN(SELECT asset FROM note_assets UNION SELECT asset FROM template_assets); VACUUM;")?;
        }
        "library"
    };
    verify(&open(temp.path(), true)?, kind)?;
    temp.as_file().sync_all()?;
    temp.persist_noclobber(path)?;
    Ok(())
}
pub fn receive(c: &mut Connection, path: &Path, backup: Option<&Path>) -> Result<Value> {
    let source = open(path, true)?;
    source.execute_batch("BEGIN")?;
    verify(
        &source,
        if backup.is_some() {
            "library"
        } else {
            "transfer"
        },
    )?;
    if let Some(previous) = backup {
        export(c, previous, None)?;
        Backup::new(&source, c)?.run_to_completion(128, Duration::from_millis(1), None)?;
        workspace::upgrade(c)?;
        return Ok(json!(previous));
    }
    let mut stmt = source.prepare("SELECT id FROM notes ORDER BY seq")?;
    let ids = stmt
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<String>>>()?;
    copy_selection(&source, c, &ids, true)?;
    Ok(json!(ids.len()))
}
pub fn markdown(path: &Path) -> Result<Value> {
    let meta = path.symlink_metadata()?;
    if !meta.is_file() || meta.len() > MAX_DOC as u64 {
        return Err("Invalid Markdown file".into());
    }
    let mut text = String::new();
    std::fs::File::open(path)?
        .take(MAX_DOC as u64 + 1)
        .read_to_string(&mut text)?;
    if text.len() > MAX_DOC {
        return Err("File too large".into());
    }
    Ok(json!({"name":path.file_name().and_then(|s|s.to_str()),"text":text}))
}
