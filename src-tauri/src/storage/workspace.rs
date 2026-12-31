use super::*;
pub(super) const SCHEMA: &str = include_str!("../workspace.sql");

pub(super) fn exists(c: &Connection) -> Result<bool> {
    Ok(
        c.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='templates'")?
            .exists([])?,
    )
}
pub(super) fn upgrade(c: &Connection) -> Result<()> {
    let tx = c.unchecked_transaction()?;
    tx.execute_batch(DETAILS)?;
    tx.execute_batch(groups::SCHEMA)?;
    tx.execute_batch(SCHEMA)?;
    tx.commit()?;
    Ok(())
}
pub(super) fn files(c: &Connection, owner: &str, d: &Derived) -> Result<()> {
    c.execute("DELETE FROM file_uses WHERE owner=?", [owner])?;
    for id in &d.files {
        c.execute(
            "INSERT OR IGNORE INTO file_uses SELECT ?1,id FROM local_files WHERE id=?2",
            params![owner, id],
        )?;
    }
    Ok(())
}
pub(super) fn templates(c: &Connection) -> Result<Value> {
    let mut stmt = c.prepare(
        "SELECT id,folder,name,title,revision FROM templates ORDER BY name COLLATE NOCASE,id",
    )?;
    let rows=stmt.query_map([],|r|Ok(json!({"id":r.get::<_,String>(0)?,"folderId":r.get::<_,String>(1)?,"name":r.get::<_,String>(2)?,"title":r.get::<_,String>(3)?,"revision":r.get::<_,i64>(4)?})))?;
    Ok(Value::Array(rows.collect::<rusqlite::Result<Vec<_>>>()?))
}
pub(super) fn content(c: &Connection, id: &str) -> Result<Value> {
    let body: String = c.query_row("SELECT body FROM templates WHERE id=?", [id], |row| {
        row.get(0)
    })?;
    if body.len() > MAX_DOC {
        return Err("Template too large".into());
    }
    Ok(serde_json::from_str(&body)?)
}
fn check(item: &Value, doc: &Value) -> Result<Derived> {
    Uuid::parse_str(string(&item["id"])?)?;
    named(string(&item["name"])?, false)?;
    if string(&item["title"])?.chars().count() > 1000 || doc["type"] != "doc" {
        return Err("Invalid template".into());
    }
    let mut d = Derived::default();
    derive(doc, &mut d, 0)?;
    Ok(d)
}
pub(super) fn save_template(c: &Connection, item: &Value) -> Result<Value> {
    let doc = &item["content"];
    let d = check(item, doc)?;
    let id = string(&item["id"])?;
    let body = serde_json::to_string(doc)?;
    if body.len() > MAX_DOC {
        return Err("Template too large".into());
    }
    let folder = string(&item["folderId"])?;
    let name = string(&item["name"])?;
    let title = string(&item["title"])?;
    let revision = item["revision"].as_i64().unwrap_or(0);
    let changed = if revision == 0 {
        c.execute(
            "INSERT INTO templates(id,folder,name,title,body,revision)
             VALUES(?1,?2,?3,?4,?5,1) ON CONFLICT(id) DO NOTHING",
            params![id, folder, name, title, body],
        )?
    } else {
        c.execute(
            "UPDATE templates SET name=?3,title=?4,body=?5,revision=revision+1
             WHERE id=?1 AND folder=?2 AND revision=?6",
            params![id, folder, name, title, body, revision],
        )?
    };
    if changed == 0 {
        return Err("Template has changed".into());
    }
    files(c, id, &d)?;
    c.execute("DELETE FROM template_assets WHERE template=?", [id])?;
    for asset in d.assets {
        c.execute(
            "INSERT INTO template_assets VALUES(?,?)",
            params![id, asset],
        )?;
    }
    Ok(Value::Null)
}
pub(super) fn verify(c: &Connection, kind: &str) -> Result<()> {
    if kind == "transfer"
        && c.prepare("SELECT 1 FROM local_files UNION ALL SELECT 1 FROM templates")?
            .exists([])?
    {
        return Err("Private data in transfer".into());
    }
    for item in templates(c)?.as_array().ok_or("Invalid templates")? {
        let id = string(&item["id"])?;
        let d = check(item, &content(c, id)?)?;
        for key in d.assets {
            if !c
                .prepare("SELECT 1 FROM template_assets WHERE template=? AND asset=?")?
                .exists(params![id, key])?
            {
                return Err("Missing template image".into());
            }
        }
    }
    Ok(())
}
pub(super) fn diagram(a: &Value, d: &mut Derived) -> Result<()> {
    let scene = &a["scene"];
    let items = scene["items"].as_array().ok_or("Invalid diagram")?;
    if scene["version"] != 1 || items.len() > 10000 {
        return Err("Unsupported diagram".into());
    }
    let mut ids = HashSet::new();
    for o in items {
        let id = string(&o["id"])?;
        let kind = string(&o["kind"])?;
        let connector = matches!(
            kind,
            "Arrow"
                | "Association"
                | "Dependency"
                | "Inheritance"
                | "Realization"
                | "Aggregation"
                | "Composition"
                | "Message"
                | "Return"
        );
        let shape = matches!(
            kind,
            "Rectangle"
                | "Rounded"
                | "Ellipse"
                | "Triangle"
                | "Diamond"
                | "Hexagon"
                | "Pentagon"
                | "Star"
                | "Cloud"
                | "Cylinder"
                | "Text"
                | "Terminator"
                | "Process"
                | "Decision"
                | "InputOutput"
                | "Document"
                | "MultipleDocuments"
                | "Database"
                | "Subprocess"
                | "ManualInput"
                | "Preparation"
                | "Delay"
                | "Connector"
                | "OffPage"
                | "Annotation"
                | "Class"
                | "Interface"
                | "Object"
                | "Enumeration"
                | "AbstractClass"
                | "Actor"
                | "UseCase"
                | "Package"
                | "Component"
                | "Node"
                | "State"
                | "Activity"
                | "Initial"
                | "Final"
                | "Fork"
                | "Join"
                | "Lifeline"
                | "Activation"
                | "Fragment"
                | "Note"
                | "Port"
                | "Artifact"
        );
        if id.is_empty()
            || !ids.insert(id)
            || !(shape || connector)
            || connector != (o.get("a").is_some() || o.get("b").is_some())
        {
            return Err("Invalid diagram object".into());
        }
        for k in ["x", "y", "w", "h", "line", "angle", "opacity"] {
            let n = o[k].as_f64().ok_or("Invalid diagram coordinate")?;
            let valid = match k {
                "w" => (0.0..=720.0).contains(&n),
                "h" => (0.0..=1e7).contains(&n),
                "line" => (0.0..=100.0).contains(&n),
                "opacity" => (0.0..=1.0).contains(&n),
                _ => n.abs() <= 1e7,
            };
            if !valid {
                return Err("Invalid diagram coordinate".into());
            }
        }
        for k in ["fill", "color"] {
            let color = string(&o[k])?;
            if color != "none"
                && !(color.len() == 7
                    && color.starts_with('#')
                    && color[1..].bytes().all(|b| b.is_ascii_hexdigit()))
            {
                return Err("Invalid color".into());
            }
        }
        if connector {
            for key in ["start", "end"] {
                if !matches!(
                    string(&o[key])?,
                    "none"
                        | "open"
                        | "arrow"
                        | "triangle"
                        | "circle"
                        | "dot"
                        | "diamond"
                        | "filledDiamond"
                ) {
                    return Err("Invalid connector head".into());
                }
            }
            if !matches!(string(&o["route"])?, "straight" | "curve" | "elbow")
                || o["labelAt"]
                    .as_f64()
                    .is_none_or(|v| !(0.0..=1.0).contains(&v))
            {
                return Err("Invalid connector route".into());
            }
            for end in [&o["a"], &o["b"]] {
                if end.get("port").is_some_and(|v| !v.is_u64())
                    || end.get("target").is_some_and(|v| !v.is_string())
                {
                    return Err("Invalid connector target".into());
                }
            }
            let via = o["via"].as_array().ok_or("Invalid connector")?;
            if via.len() > 500 {
                return Err("Too many bends".into());
            }
            for p in via.iter().chain([&o["a"], &o["b"]]) {
                for k in ["x", "y"] {
                    if p[k].as_f64().is_none_or(|v| v.abs() > 1e7) {
                        return Err("Invalid connector".into());
                    }
                }
            }
        }
        let s = string(&o["label"])?;
        if s.encode_utf16().count() > 32000 {
            return Err("Label too long".into());
        }
        d.text.push_str(s);
        d.text.push('\n');
    }
    Ok(())
}
