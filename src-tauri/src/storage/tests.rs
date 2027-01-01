use super::*;
// Reconstruct actual legacy schemas, before defaults and clocks existed.
fn remove_progress(c: &Connection) -> Result<()> {
    c.execute_batch("DROP TABLE note_sessions; DROP TABLE note_sprints; DROP TABLE cycle_options;
        DELETE FROM tags WHERE id LIKE 'builtin:%'; DELETE FROM tag_groups WHERE group_key LIKE char(1)||'%';")?;
    Ok(())
}
fn note(id: &str) -> Value {
    json!({"id":id,"title":"Đề mục","createdAt":now(),"updatedAt":now(),"pinned":true,"folderId":QUICK,"content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Tiếng Việt nhiều dấu ".repeat(90)}]}]}})
}
fn db() -> Connection {
    let c = create(Path::new(":memory:"), "library").unwrap();
    c.execute_batch("PRAGMA trusted_schema=OFF").unwrap();
    c
}
#[test]
fn formulas_round_trip_and_are_searchable() -> Result<()> {
    let mut c = db();
    let id = uuid();
    let mut n = note(&id);
    n["content"] = json!({"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"mathInline","attrs":{"latex":"x^2"}}]},
        {"type":"mathBlock","attrs":{"latex":r"\frac{a}{b}"}}
    ]});
    command(&mut c, json!({"op":"create","note":n}))?;
    assert_eq!(
        command(&mut c, json!({"op":"page","query":"frac"}))?["total"],
        1
    );
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("math.notes");
    transfer::export(&c, &path, Some(std::slice::from_ref(&id)))?;
    assert_eq!(document(&open(&path, true)?, &id)?, n["content"]);
    for (kind, latex) in [
        ("mathInline", "x"),
        ("mathBlock", " "),
        ("mathBlock", &"a".repeat(4097)),
    ] {
        n["id"] = json!(uuid());
        n["content"] = json!({"type":"doc","content":[{"type":kind,"attrs":{"latex":latex}}]});
        assert!(command(&mut c, json!({"op":"create","note":n})).is_err());
    }
    Ok(())
}

#[test]
fn archive_and_search() -> Result<()> {
    let mut c = db();
    let id = uuid();
    let n = note(&id);
    command(&mut c, json!({"op":"create","note":n}))?;
    for q in ["tieng viet", "đề", "ie", "nhieu dau"] {
        assert_eq!(command(&mut c, json!({"op":"page","query":q}))?["total"], 1)
    }
    let codec = |c: &Connection| {
        c.query_row("SELECT codec FROM note_documents", [], |r| {
            r.get::<_, i32>(0)
        })
    };
    assert_eq!(codec(&c)?, 1);
    command(&mut c, json!({"op":"archive","ids":[id]}))?;
    assert_eq!(codec(&c)?, 6);
    assert_eq!(
        command(&mut c, json!({"op":"page","view":"archive","query":"viet"}))?["total"],
        0
    );
    assert_eq!(
        command(
            &mut c,
            json!({"op":"page","view":"archive","query":"de muc"})
        )?["total"],
        1
    );
    assert_eq!(query::get(&c, &id)?.content, n["content"]);
    command(&mut c, json!({"op":"unarchive","ids":[id]}))?;
    assert_eq!(
        command(&mut c, json!({"op":"page","query":"viet"}))?["total"],
        1
    );
    assert!(command(&mut c, json!({"op":"save","note":n})).is_err());
    command(&mut c, json!({"op":"delete","ids":[id]}))?;
    assert_eq!(
        command(&mut c, json!({"op":"page","query":"viet"}))?["total"],
        0
    );
    Ok(())
}
#[test]
fn atomic_move_and_conditional_undo() -> Result<()> {
    let mut c = db();
    let a = uuid();
    let b = uuid();
    let dst = uuid();
    let other = uuid();
    command(&mut c, json!({"op":"import","notes":[note(&a),note(&b)]}))?;
    for id in [&dst, &other] {
        command(&mut c, json!({"op":"folder","id":id,"name":id}))?;
    }
    assert!(c
        .execute("DELETE FROM folders WHERE id='quicknotes'", [])
        .is_err());
    assert!(command(
        &mut c,
        json!({"op":"move","ids":[a,"missing"],"target":dst})
    )
    .is_err());
    assert_eq!(query::get(&c, &a)?.folder_id, QUICK);
    command(&mut c, json!({"op":"move","ids":[a],"target":other}))?;
    let m = command(&mut c, json!({"op":"move","ids":[a,b],"target":dst}))?;
    command(&mut c, json!({"op":"move","ids":[b],"target":other}))?;
    command(&mut c, json!({"op":"move","ids":[b],"target":dst}))?;
    assert_eq!(command(&mut c, json!({"op":"undo","moves":m}))?, 1);
    assert_eq!(query::get(&c, &a)?.folder_id, other);
    assert_eq!(query::get(&c, &b)?.folder_id, dst);
    Ok(())
}
#[test]
fn transfer_and_restore() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let lib = Library::new(dir.path().join("library.sqlite3"));
    lib.with(|c| {
        let a = uuid();
        let b = uuid();
        let mut n = note(&a);
        n["content"]["content"][0]["content"][0] =
            json!({"type":"noteLink","attrs":{"id":b,"label":"target"}});
        command(c, json!({"op":"import","notes":[n,note(&b)]}))?;
        let p = dir.path().join("out.notes");
        let backup = dir.path().join("out.notesbackup");
        let prior = dir.path().join("prev.notesbackup");
        transfer::export(c, &p, Some(&[a, b]))?;
        transfer::export(c, &backup, None)?;
        transfer::receive(c, &p, None)?;
        assert_eq!(query::info(c, false)?["live"], 4);
        assert_eq!(
            c.query_row("SELECT count(DISTINCT target) FROM note_links", [], |r| r
                .get::<_, i64>(
                0
            ))?,
            2
        );
        assert!(transfer::receive(c, &p, Some(&prior)).is_err());
        transfer::receive(c, &backup, Some(&prior))?;
        assert_eq!(query::info(c, false)?["live"], 2);
        assert_eq!(query::info(&open(&prior, true)?, false)?["live"], 4);
        Ok(())
    })
}

#[test]
fn pages_do_not_load_documents_and_index_can_be_rebuilt() -> Result<()> {
    let mut c = db();
    let notes = (0..245)
        .map(|i| {
            let mut n = note(&uuid());
            n["title"] = json!(format!("Bài {i:04}"));
            n
        })
        .collect::<Vec<_>>();
    command(&mut c, json!({"op":"import","notes":notes}))?;
    let first = command(&mut c, json!({"op":"page","sort":"title"}))?;
    assert_eq!(first["items"].as_array().unwrap().len(), 100);
    assert!(first["items"][0].get("content").is_none());
    assert_eq!(
        first["items"][0]["preview"]
            .as_str()
            .unwrap()
            .chars()
            .count(),
        160
    );
    let second = command(
        &mut c,
        json!({"op":"page","sort":"title","offset":100,"after":first["items"][99]}),
    )?;
    assert_eq!(second["items"][0]["title"], "Bài 0100");
    let last = command(
        &mut c,
        json!({"op":"page","sort":"title","locate":notes[244]["id"]}),
    )?;
    assert_eq!(last["offset"], 200);
    assert_eq!(last["index"], 244);
    c.execute("DELETE FROM note_search", [])?;
    command(&mut c, json!({"op":"rebuild"}))?;
    assert_eq!(
        command(&mut c, json!({"op":"page","query":"tieng"}))?["total"],
        245
    );
    command(&mut c, json!({"op":"optimize"}))?;
    Ok(())
}
#[test]
fn image_sharing_archive_fallback_and_permanent_cleanup() -> Result<()> {
    let mut c = db();
    let img = include_bytes!("../../icons/32x32.png");
    let k = store_image(&c, img)?;
    assert_eq!(store_image(&c, img)?, k);
    let asset_count =
        |c: &Connection| c.query_row("SELECT count(*) FROM assets", [], |r| r.get::<_, i64>(0));
    assert_eq!(asset_count(&c)?, 1);
    let id = uuid();
    let f = uuid();
    let tag = uuid();
    command(&mut c, json!({"op":"folder","id":f,"name":"Dự án"}))?;
    command(
        &mut c,
        json!({"op":"tag","id":tag,"name":"Thẻ","color":1,"shade":12}),
    )?;
    let mut n = note(&id);
    n["folderId"] = json!(f);
    n["tagIds"] = json!([tag]);
    n["content"]["content"][0]["content"][0] =
        json!({"type":"noteImage","attrs":{"width":45,"caption":"Ảnh","key":k}});
    command(&mut c, json!({"op":"create","note":n}))?;
    let copy = command(&mut c, json!({"op":"duplicate","ids":[id]}))?;
    command(&mut c, json!({"op":"archive","ids":[id]}))?;
    command(&mut c, json!({"op":"removeFolder","id":f,"target":QUICK}))?;
    let old = query::get(&c, &id)?;
    assert!(old.archived_at.is_some());
    assert_eq!(old.folder_id, QUICK);
    assert_eq!(
        command(
            &mut c,
            json!({"op":"page","view":"archive","filters":{"tags":[tag],"folder":QUICK}})
        )?["total"],
        1
    );
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("a.notes");
    transfer::export(&c, &path, Some(std::slice::from_ref(&id)))?;
    let mut target = db();
    transfer::receive(&mut target, &path, None)?;
    assert_eq!(image(&target, &k)?, img);
    assert_eq!(query::info(&target, true)?["tags"][0]["shade"], 12);
    command(&mut c, json!({"op":"delete","ids":[copy]}))?;
    assert_eq!(image(&c, &k)?, img);
    command(&mut c, json!({"op":"delete","ids":[id]}))?;
    assert_eq!(asset_count(&c)?, 0);
    Ok(())
}
#[test]
fn invalid_payload_is_atomic_and_backup_never_clobbers() -> Result<()> {
    let mut c = db();
    let mut bad = note(&uuid());
    bad["content"]["content"][0]["content"][0]["marks"] =
        json!([{"type":"link","attrs":{"href":"javascript:bad"}}]);
    assert!(command(&mut c, json!({"op":"import","notes":[note(&uuid()),bad]})).is_err());
    assert_eq!(query::info(&c, false)?["live"], 0);
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("bad.notesbackup");
    std::fs::write(&path, "untouched")?;
    assert!(transfer::export(&c, &path, None).is_err());
    assert!(transfer::receive(&mut c, &path, Some(&dir.path().join("keep"))).is_err());
    assert_eq!(std::fs::read(&path)?, b"untouched");
    Ok(())
}

#[test]
fn tag_groups_survive_transfers_and_do_not_override_local_tags() -> Result<()> {
    let mut c = db();
    let id = uuid();
    let tag = uuid();
    let mut n = note(&id);
    let update =
        |group: Value| json!({"op":"tag","id":tag,"name":"Đang làm","color":3,"group":group});
    command(&mut c, update(json!("Tiến độ")))?;
    n["tagIds"] = json!([tag]);
    command(&mut c, json!({"op":"create","note":n}))?;
    for invalid in [json!(" "), json!("a".repeat(65)), json!(78)] {
        assert!(command(&mut c, update(invalid)).is_err());
    }
    assert_eq!(query::info(&c, false)?["tags"][0]["group"], "Tiến độ");
    let dir = tempfile::tempdir()?;
    let selection = dir.path().join("group.notes");
    let backup = dir.path().join("group.notesbackup");
    transfer::export(&c, &selection, Some(&[id]))?;
    transfer::export(&c, &backup, None)?;
    let mut imported = db();
    transfer::receive(&mut imported, &selection, None)?;
    let info = query::info(&imported, false)?;
    assert_eq!(info["tags"][0]["group"], "Tiến độ");
    assert_ne!(info["tags"][0]["id"], tag);
    command(&mut c, update(json!("Công việc")))?;
    transfer::receive(&mut c, &selection, None)?;
    let info = query::info(&c, false)?;
    assert_eq!(info["tags"][0]["group"], "Công việc");
    assert_eq!(info["tags"][0]["count"], 2);
    command(&mut c, update(Value::Null))?;
    assert!(query::info(&c, false)?["tags"][0]["group"].is_null());
    transfer::receive(
        &mut c,
        &backup,
        Some(&dir.path().join("before.notesbackup")),
    )?;
    assert_eq!(query::info(&c, false)?["tags"][0]["group"], "Tiến độ");
    command(&mut c, json!({"op":"removeTag","id":tag}))?;
    assert!(!c
        .prepare("SELECT 1 FROM tag_details WHERE tag NOT LIKE 'builtin:%'")?
        .exists([])?);
    assert_eq!(query::info(&c, false)?["live"], 1);
    Ok(())
}

#[test]
fn legacy_libraries_and_transfers_without_groups_still_work() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("old.sqlite3");
    let selection = dir.path().join("old.notes");
    let backup = dir.path().join("old.notesbackup");
    let id = uuid();
    let tag = uuid();
    let mut c = create(&path, "library")?;
    let mut n = note(&id);
    command(&mut c, json!({"op":"tag","id":tag,"name":"Old","color":1}))?;
    n["tagIds"] = json!([tag]);
    command(&mut c, json!({"op":"create","note":n}))?;
    transfer::export(&c, &selection, Some(std::slice::from_ref(&id)))?;
    remove_progress(&open(&selection, false)?)?;
    remove_progress(&c)?;
    open(&selection, false)?
        .execute_batch("DROP TABLE tag_details; DROP TABLE folder_descriptions")?;
    c.execute_batch("DROP TABLE tag_details; DROP TABLE folder_descriptions")?;
    c.backup("main", &backup, None)?;
    drop(c);
    Library::new(path).with(|c| {
        assert!(query::info(c, false)?["tags"][0]["group"].is_null());
        transfer::receive(c, &selection, None)?;
        assert_eq!(query::info(c, false)?["tags"][0]["count"], 2);
        transfer::receive(c, &backup, Some(&dir.path().join("safety.notesbackup")))?;
        assert_eq!(
            query::get(c, &id)?.tag_ids,
            vec![tag.clone(), "builtin:time".into(), "builtin:todo".into()]
        );
        command(
            c,
            json!({"op":"tag","id":tag,"name":"Old","color":1,"group":"Stage"}),
        )?;
        assert_eq!(query::info(c, false)?["tags"][0]["group"], "Stage");
        Ok(())
    })
}

#[test]
fn user_descriptions_round_trip_and_can_be_cleared_independently() -> Result<()> {
    let mut c = db();
    let folder = uuid();
    let id = uuid();
    let tag = uuid();
    let folder_text = "Tài liệu chung\nDùng cho cả nhóm";
    let tag_text = "Việc cần duyệt trước thứ Sáu";
    command(
        &mut c,
        json!({"op":"folder","id":folder,"name":"Work","description":folder_text}),
    )?;
    command(
        &mut c,
        json!({"op":"folder","id":QUICK,"name":"QuickNotes","description":"Capture here"}),
    )?;
    assert!(command(
        &mut c,
        json!({"op":"folder","id":QUICK,"name":"Rename","description":"Changed"})
    )
    .is_err());
    command(
        &mut c,
        json!({"op":"tag","id":tag,"name":"Review","color":2,"group":"Status","description":tag_text}),
    )?;
    let mut n = note(&id);
    n["folderId"] = json!(folder);
    n["tagIds"] = json!([tag]);
    command(&mut c, json!({"op":"create","note":n}))?;
    let dir = tempfile::tempdir()?;
    let selection = dir.path().join("descriptions.notes");
    let backup = dir.path().join("descriptions.notesbackup");
    transfer::export(&c, &selection, Some(&[id]))?;
    transfer::export(&c, &backup, None)?;
    let mut imported = db();
    transfer::receive(&mut imported, &selection, None)?;
    let info = query::info(&imported, false)?;
    assert_eq!(info["tags"][0]["description"], tag_text);
    assert_eq!(info["tags"][0]["group"], "Status");
    assert_eq!(info["folders"][1]["description"], folder_text);
    assert!(command(
        &mut c,
        json!({"op":"folder","id":folder,"name":"Oops","description":"a".repeat(501)})
    )
    .is_err());
    assert_eq!(query::info(&c, false)?["folders"][1]["name"], "Work");
    command(
        &mut c,
        json!({"op":"folder","id":folder,"name":"Work","description":"  "}),
    )?;
    command(
        &mut c,
        json!({"op":"tag","id":tag,"name":"Review","color":2,"description":""}),
    )?;
    let info = query::info(&c, false)?;
    assert_eq!(info["folders"][1]["description"], "");
    assert_eq!(info["tags"][0]["description"], "");
    assert_eq!(info["tags"][0]["group"], "Status");
    transfer::receive(
        &mut c,
        &backup,
        Some(&dir.path().join("safety.notesbackup")),
    )?;
    let info = query::info(&c, true)?;
    assert_eq!(info["folders"][0]["description"], "Capture here");
    assert_eq!(info["folders"][1]["description"], folder_text);
    assert_eq!(info["tags"][0]["description"], tag_text);
    Ok(())
}

#[test]
fn templates_files_diagrams_and_private_backups() -> Result<()> {
    let mut c = db();
    let mut n = note(&uuid());
    let file = uuid();
    let folder = uuid();
    let template = uuid();
    command(&mut c, json!({"op":"folder","id":folder,"name":"Plans"}))?;
    c.execute(
        "INSERT INTO local_files VALUES(?,?)",
        params![file, "/private/directory/report.pdf"],
    )?;
    n["content"] = json!({"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"fileLink","attrs":{"label":"report.pdf","id":file}}]},
        {"type":"diagram","attrs":{"scene":{"version":1,"items":[{"id":"box","kind":"Rectangle","x":1,"y":2,"w":80,"h":70,"line":1,"angle":0,"opacity":1,"fill":"#ffffff","color":"#000000","label":"Quy trình"}]}}}
    ]});
    command(&mut c, json!({"op":"create","note":n}))?;
    let item = json!({"name":"Report","title":"Report {{date}}","id":template,"folderId":folder,"content":n["content"]});
    command(&mut c, json!({"op":"saveTemplate","item":item}))?;
    assert!(command(&mut c, json!({"op":"saveTemplate","item":item})).is_err());
    command(
        &mut c,
        json!({"op":"removeFolder","id":folder,"target":QUICK}),
    )?;
    assert_eq!(
        command(&mut c, json!({"op":"templates"}))?[0]["folderId"],
        QUICK
    );
    for q in ["report.pdf", "quy trinh"] {
        assert_eq!(command(&mut c, json!({"op":"page","query":q}))?["total"], 1);
    }
    let dir = tempfile::tempdir()?;
    let p = dir.path().join("share.notes");
    let backup = dir.path().join("private.notesbackup");
    transfer::export(&c, &p, Some(&[string(&n["id"])?.to_owned()]))?;
    transfer::export(&c, &backup, None)?;
    let shared = open(&p, true)?;
    assert!(!shared.prepare("SELECT 1 FROM local_files")?.exists([])?);
    assert_eq!(
        document(&shared, string(&n["id"])?)?["content"][0]["content"][0]["attrs"]["id"],
        ""
    );
    let mut copy = db();
    transfer::receive(
        &mut copy,
        &backup,
        Some(&dir.path().join("before.notesbackup")),
    )?;
    assert_eq!(workspace::content(&copy, &template)?, n["content"]);
    assert!(copy.prepare("SELECT 1 FROM local_files")?.exists([])?);
    let mut draft = item;
    draft["folderId"] = json!(QUICK);
    draft["revision"] = json!(2);
    command(&mut copy, json!({"op":"saveTemplate","item":draft}))?;
    assert!(command(&mut copy, json!({"op":"saveTemplate","item":draft})).is_err());
    command(
        &mut copy,
        json!({"op":"deleteTemplate","id":template,"revision":3}),
    )?;
    draft["revision"] = json!(3);
    assert!(command(&mut copy, json!({"op":"saveTemplate","item":draft})).is_err());
    assert_eq!(workspace::templates(&copy)?, json!([]));
    Ok(())
}

#[test]
fn workspace_upgrade_keeps_the_previous_library_and_only_backs_up_once() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("library.sqlite3");
    let mut old = create(&path, "library")?;
    let id = uuid();
    let original = note(&id);
    command(&mut old, json!({"op":"create","note":original}))?;
    old.execute_batch(
        "DROP TABLE template_tags; DROP TABLE template_sources;
        DROP TRIGGER remove_note_files;
        DROP TABLE file_uses; DROP TABLE local_files;
        DROP TABLE template_assets; DROP TABLE templates;",
    )?;
    drop(old);
    for _ in 0..2 {
        Library::new(path.clone()).with(|db| {
            assert!(workspace::exists(db)?);
            assert_eq!(query::get(db, &id)?.content, original["content"]);
            Ok(())
        })?;
    }
    let backups: Vec<_> = std::fs::read_dir(dir.path())?
        .filter_map(|p| p.ok())
        .filter(|p| {
            p.file_name()
                .to_string_lossy()
                .starts_with("before-workspace-")
        })
        .collect();
    assert_eq!(backups.len(), 1);
    let previous = open(&backups[0].path(), true)?;
    assert!(!workspace::exists(&previous)?);
    assert_eq!(query::get(&previous, &id)?.content, original["content"]);
    drop(previous);
    let mut restored = db();
    transfer::receive(
        &mut restored,
        &backups[0].path(),
        Some(&dir.path().join("safety.notesbackup")),
    )?;
    assert!(workspace::exists(&restored)?);
    assert_eq!(query::get(&restored, &id)?.content, original["content"]);
    Ok(())
}

#[test]
fn tag_types_preserve_old_assignments_and_enforce_exclusive_states() -> Result<()> {
    let mut c = db();
    let (a, b, x, y) = (uuid(), uuid(), uuid(), uuid());
    let first = json!({"op":"tag","id":a,"name":"Draft","group":"Tiến độ","color":0});
    command(&mut c, first.clone())?;
    command(
        &mut c,
        json!({"op":"tag","id":b,"name":"Doing","group":"TIẾN ĐỘ","color":1}),
    )?;
    for id in [&x, &y] {
        let mut n = note(id);
        n["tagIds"] = json!([a, b]);
        command(&mut c, json!({"op":"create","note":n}))?;
    }
    assert_eq!(
        query::info(&c, false)?["tagGroups"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    let mut convert = first.clone();
    convert["policy"] = json!({"kind":"dynamic","order":[b,a],"cycle":true});
    assert!(command(&mut c, convert.clone()).is_err());
    assert_eq!(
        query::get(&c, &x)?.tag_ids,
        vec![
            a.clone(),
            b.clone(),
            "builtin:time".into(),
            "builtin:todo".into()
        ]
    );
    command(&mut c, json!({"op":"assign","ids":[x,y],"remove":b}))?;
    command(&mut c, convert)?;
    command(&mut c, json!({"op":"assign","ids":[x,y],"add":b}))?;
    for id in [&x, &y] {
        assert_eq!(
            query::get(&c, id)?.tag_ids,
            vec![b.clone(), "builtin:time".into(), "builtin:draft".into()]
        );
    }
    let mut invalid = note(&uuid());
    invalid["tagIds"] = json!([a, b]);
    assert!(command(&mut c, json!({"op":"create","note":invalid})).is_err());
    let info = query::info(&c, false)?;
    assert_eq!(info["tagGroups"][0]["order"], json!([b, a]));
    assert_eq!(info["tagGroups"][0]["cycle"], true);
    Ok(())
}

#[test]
fn deadlines_are_per_note_and_travel_with_their_workflows() -> Result<()> {
    let mut c = db();
    let (a, b, t, x, y) = (uuid(), uuid(), uuid(), uuid(), uuid());
    command(
        &mut c,
        json!({"op":"tag","id":a,"name":"Doing","color":0,"group":"Flow","policy":{"kind":"dynamic","cycle":true}}),
    )?;
    command(
        &mut c,
        json!({"op":"tag","id":b,"name":"Done","color":1,"group":"Flow","policy":{"kind":"dynamic","cycle":true}}),
    )?;
    command(
        &mut c,
        json!({"op":"tag","id":t,"name":"Due","color":2,"group":"Time","policy":{"kind":"temporal"}}),
    )?;
    let now = Utc::now().timestamp_millis();
    for (id, delta) in [(&x, 3600000), (&y, -3600000)] {
        let mut n = note(id);
        n["tagIds"] = json!([a]);
        command(&mut c, json!({"op":"create","note":n}))?;
        command(
            &mut c,
            json!({"op":"assign","ids":[id],"add":t,"deadline":{"dueAt":now+delta,"mode":"countdown","finishTag":b}}),
        )?;
    }
    let filter = |f: &str| json!({"op":"page","filters":{"deadline":f}});
    assert_eq!(command(&mut c, filter("soon"))?["items"][0]["id"], x);
    assert_eq!(command(&mut c, filter("overdue"))?["items"][0]["id"], y);
    assert!(command(
        &mut c,
        json!({"op":"tag","id":t,"name":"Due","color":2,"group":"Time","policy":{"kind":"static"}})
    )
    .is_err());
    command(&mut c, json!({"op":"assign","ids":[x],"add":b}))?;
    let done = command(&mut c, filter("completed"))?;
    assert!(done["items"][0]["deadlines"][&t]["completedAt"].is_number());
    assert_eq!(command(&mut c, filter("soon"))?["total"], 0);
    command(&mut c, json!({"op":"assign","ids":[x],"add":a}))?;
    assert_eq!(command(&mut c, filter("completed"))?["total"], 0);
    let copy = command(&mut c, json!({"op":"duplicate","ids":[x]}))?;
    assert_eq!(command(&mut c, filter("soon"))?["total"], 2);
    command(&mut c, json!({"op":"assign","ids":[copy],"remove":t}))?;
    assert_eq!(command(&mut c, filter("soon"))?["total"], 1);
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("flow.notes");
    transfer::export(&c, &path, Some(&[x]))?;
    let mut other = db();
    transfer::receive(&mut other, &path, None)?;
    let info = query::info(&other, false)?;
    assert_eq!(info["tags"].as_array().unwrap().len(), 7);
    assert_eq!(info["tagGroups"][0]["cycle"], true);
    let page = command(&mut other, filter("soon"))?;
    let item = &page["items"][0];
    let finish = &info["tagGroups"][0]["order"][1];
    assert_ne!(finish, &b);
    command(
        &mut other,
        json!({"op":"assign","ids":[item["id"]],"add":finish}),
    )?;
    assert_eq!(command(&mut other, filter("completed"))?["total"], 1);
    Ok(())
}

#[test]
fn pre_type_backups_upgrade_as_static_without_rewriting_tags() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("legacy.sqlite3");
    let backup = dir.path().join("legacy.notesbackup");
    let selection = dir.path().join("legacy.notes");
    let (id, a, b) = (uuid(), uuid(), uuid());
    let mut c = create(&path, "library")?;
    for (tag, name) in [(&a, "Frontend"), (&b, "Backend")] {
        command(
            &mut c,
            json!({"op":"tag","id":tag,"name":name,"color":1,
            "group":"Tech","description":"Existing tag"}),
        )?;
    }
    let mut n = note(&id);
    n["tagIds"] = json!([b, a]);
    command(&mut c, json!({"op":"create","note":n}))?;
    transfer::export(&c, &selection, Some(std::slice::from_ref(&id)))?;
    remove_progress(&open(&selection, false)?)?;
    remove_progress(&c)?;
    let legacy = "DROP TABLE note_deadlines; DROP TABLE group_members; DROP TABLE tag_groups;";
    open(&selection, false)?.execute_batch(legacy)?;
    c.execute_batch(legacy)?;
    transfer::export(&c, &backup, None)?;
    drop(c);

    Library::new(path).with(|c| {
        assert_eq!(
            query::info(c, false)?["tagGroups"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        assert_eq!(
            query::get(c, &id)?.tag_ids,
            vec![
                b.clone(),
                a.clone(),
                "builtin:time".into(),
                "builtin:todo".into()
            ]
        );
        transfer::receive(c, &selection, None)?;
        assert_eq!(query::info(c, false)?["tags"][0]["count"], 2);
        transfer::receive(c, &backup, Some(&dir.path().join("before.notesbackup")))?;
        let info = query::info(c, false)?;
        assert_eq!(info["tagGroups"].as_array().unwrap().len(), 2);
        assert_eq!(info["tags"][1]["description"], "Existing tag");
        assert_eq!(info["tags"][1]["group"], "Tech");
        let restored = query::get(c, &id)?;
        assert_eq!(
            restored.tag_ids,
            vec![
                b.clone(),
                a.clone(),
                "builtin:time".into(),
                "builtin:todo".into()
            ]
        );
        assert_eq!(restored.content, n["content"]);
        assert_eq!(restored.revision, 1);
        Ok(())
    })
}

#[test]
fn starter_is_atomic_and_preserves_user_content() -> Result<()> {
    let mut c = db();
    let original = uuid();
    command(&mut c, json!({"op":"create","note":note(&original)}))?;
    command(
        &mut c,
        json!({"op":"folder","id":QUICK,"name":"QuickNotes","description":"Mine"}),
    )?;
    let id = uuid();
    let tag = uuid();
    let mut guide = note(&id);
    guide["tagIds"] = json!([tag]);
    let mut request = json!({"op":"starter","items":[
        {"op":"folder","id":QUICK,"name":"QuickNotes","description":"Inbox"},
        {"op":"folder","id":uuid(),"name":"Home"},
        {"op":"tag","id":tag,"name":"Ready","group":"Workflow","color":5,
            "policy":{"kind":"dynamic","order":[tag]}}
    ],"note":guide});
    request["note"]["id"] = json!("invalid");
    assert!(command(&mut c, request.clone()).is_err());
    let info = query::info(&c, false)?;
    assert_eq!(info["folders"].as_array().unwrap().len(), 1);
    assert_eq!(info["tags"].as_array().unwrap().len(), 4);
    request["note"]["id"] = json!(id);
    command(&mut c, request.clone())?;
    assert!(command(&mut c, request).is_err());
    let info = query::info(&c, false)?;
    assert_eq!(info["folders"][0]["description"], "Mine");
    assert_eq!(info["live"], 2);
    assert_eq!(info["tagGroups"][0]["order"], json!([tag]));
    assert_eq!(
        query::get(&c, &id)?.tag_ids,
        vec![tag, "builtin:time".into(), "builtin:draft".into()]
    );
    assert_eq!(query::get(&c, &original)?.title, "Đề mục");
    Ok(())
}

#[test]
fn convert_and_search() -> Result<()> {
    let mut c = db();
    let id = uuid();
    let tag = uuid();
    command(
        &mut c,
        json!({"op":"tag","id":tag,"name":"Due","color":2,"group":"Time","policy":{"kind":"temporal","order":[tag]}}),
    )?;
    let mut n = note(&id);
    n["tagIds"] = json!([tag]);
    n["deadlines"] = json!({tag.clone():{"dueAt":1700000000000i64,"mode":"deadline"}});
    let img = include_bytes!("../../icons/32x32.png");
    let key = store_image(&c, img)?;
    let file = uuid();
    let link = uuid();
    c.execute(
        "INSERT INTO local_files VALUES(?,?)",
        params![file, "/private/directory/notes.pdf"],
    )?;
    n["content"]["content"][0]["content"]
        .as_array_mut()
        .unwrap()
        .extend([
            json!({"type":"noteImage","attrs":{"width":45,"caption":"Ảnh","key":key}}),
            json!({"type":"fileLink","attrs":{"label":"notes.pdf","id":file}}),
            json!({"type":"noteLink","attrs":{"label":"Hồ sơ","id":link}}),
        ]);
    command(&mut c, json!({"op":"create","note":n}))?;
    assert_eq!(
        command(
            &mut c,
            json!({"op":"page","filters":{"deadlineSets":[["soon","overdue"],["open"]]}})
        )?["total"],
        1
    );
    assert_eq!(
        command(
            &mut c,
            json!({"op":"page","filters":{"deadlineSets":[["soon"],["overdue"]]}})
        )?["total"],
        0
    );
    let q = json!({"op":"page","filters":{"folders":[[QUICK,"a"]],"texts":[["viet","absent"]],"tagSets":[[tag,"b"]]}});
    assert_eq!(command(&mut c, q.clone())?["total"], 1);
    assert_eq!(
        command(&mut c, json!({"op":"quick","term":"dm","ids":[]}))?[0]["id"],
        id
    );
    assert!(command(&mut c, json!({"op":"toTemplate","ids":[id,"bad"]})).is_err());
    assert_eq!(command(&mut c, q.clone())?["total"], 1);
    let versions = command(&mut c, json!({"op":"toTemplate","ids":[id]}))?;
    assert_eq!(command(&mut c, q.clone())?["total"], 0);
    assert_eq!(
        workspace::templates(&c)?[0]["tagIds"],
        json!([tag, "builtin:todo", "builtin:draft"])
    );
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("backup");
    transfer::export(&c, &path, None)?;
    let mut restored = open(&path, false)?;
    command(
        &mut restored,
        json!({"op":"toNote","ids":[id],"versions":versions,"undo":true}),
    )?;
    let saved = query::get(&restored, &id)?;
    assert_eq!(saved.content, n["content"]);
    assert_eq!(image(&restored, &key)?, img);
    assert!(restored
        .prepare("SELECT 1 FROM file_uses WHERE owner=? AND file=?")?
        .exists(params![id, file])?);
    assert!(restored
        .prepare("SELECT 1 FROM note_links WHERE source=? AND target=?")?
        .exists(params![id, link])?);
    assert!(saved.pinned && saved.deadlines.contains_key(&tag));
    assert_eq!(command(&mut restored, q)?["total"], 1);
    Ok(())
}

#[test]
fn quick_and_body_search_over_ten_thousand_rows() -> Result<()> {
    let mut c = db();
    c.execute_batch("WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<10000)
        INSERT INTO notes(id,folder,title,folded,preview,created,updated,pinned)
        SELECT printf('n%05d',i),'quicknotes','Đề '||i,'de '||i,'','2026-01-01','2026-01-01',0 FROM seq;
        INSERT INTO note_search(rowid,body) SELECT seq,'noi dung '||seq FROM notes;")?;
    let quick = command(&mut c, json!({"op":"quick","term":"Đề 1","ids":["n01000"]}))?;
    assert_eq!(quick.as_array().unwrap().len(), 40);
    assert_eq!(quick[0]["id"], "n00001");
    assert_eq!(quick[1]["id"], "n01000");
    let page = command(
        &mut c,
        json!({"op":"page","filters":{"texts":[["Nội dung 10000"]]}}),
    )?;
    assert_eq!(page["total"], 1);
    assert_eq!(page["items"][0]["id"], "n10000");
    Ok(())
}

#[test]
fn restoring_previous_template_schema_preserves_custom_names() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("old.notesbackup");
    let mut old = create(&path, "library")?;
    let id = uuid();
    let item = json!({"name":"Custom label","title":"Other title","id":id,"folderId":QUICK,"content":note(&id)["content"]});
    command(&mut old, json!({"op":"saveTemplate","item":item}))?;
    old.execute_batch("DROP TABLE template_tags; DROP TABLE template_sources;")?;
    drop(old);
    let mut c = db();
    transfer::receive(&mut c, &path, Some(&dir.path().join("safety.notesbackup")))?;
    let templates = workspace::templates(&c)?;
    assert_eq!(templates[0]["name"], "Custom label");
    assert_eq!(templates[0]["tagIds"], json!([]));
    assert_eq!(workspace::content(&c, &id)?, item["content"]);
    Ok(())
}

#[test]
fn tracking_is_atomic_and_portable() -> Result<()> {
    let mut c = db();
    let (id, backlog, doing, done) = (uuid(), uuid(), uuid(), uuid());
    for (state, name) in [(&backlog, "Backlog"), (&doing, "Doing"), (&done, "Done")] {
        command(
            &mut c,
            json!({"op":"tag","id":state,"name":name,"group":"Ship","color":1}),
        )?;
    }
    command(
        &mut c,
        json!({"op":"tag","id":done,"name":"Done","group":"Ship","color":1,"policy":{
        "kind":"dynamic","order":[backlog,doing,done],"cycle":true,"cycleStartTagId":doing,"countSprints":true}}),
    )?;
    command(&mut c, json!({"op":"create","note":note(&id)}))?;
    assert_eq!(
        query::get(&c, &id)?.tag_ids,
        ["builtin:time", "builtin:todo", "builtin:draft"]
    );
    assert!(command(&mut c, json!({"op":"removeTag","id":"builtin:draft"})).is_err());
    command(&mut c, json!({"op":"assign","ids":[id],"add":done}))?;
    let step = json!({"op":"advance","tag":done,"ids":[id]});
    command(&mut c, step.clone())?;
    assert!(command(&mut c, step).is_err());
    let n = query::get(&c, &id)?;
    assert_eq!(n.sprints["ship"], 1);
    assert!(n.tag_ids.contains(&doing));
    let timer = "builtin:time";
    command(
        &mut c,
        json!({"op":"timer","action":"start","ids":[id],"tag":timer}),
    )?;
    let start = query::get(&c, &id)?.timers[timer]["started"].clone();
    for action in ["mark", "stop"] {
        command(
            &mut c,
            json!({"op":"timer","action":action,"ids":[id],"tag":timer,"started":start,"name":"UI"}),
        )?;
    }
    assert_eq!(
        command(
            &mut c,
            json!({"op":"page","filters":{"deadline":"stopped"}})
        )?["total"],
        1
    );
    let versions = command(&mut c, json!({"op":"toTemplate","ids":[id]}))?;
    command(
        &mut c,
        json!({"op":"toNote","ids":[id],"versions":versions}),
    )?;
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("progress.notes");
    transfer::export(&c, &path, Some(std::slice::from_ref(&id)))?;
    let mut other = db();
    transfer::receive(&mut other, &path, None)?;
    let imported = command(&mut other, json!({"op":"page"}))?["items"][0].clone();
    assert_eq!(imported["sprints"]["ship"], 1);
    let log = command(
        &mut other,
        json!({"op":"history","id":imported["id"],"tag":timer}),
    )?;
    assert_eq!(log[0]["markers"][0]["name"], "UI");
    let flow = groups::policies(&other)?
        .into_iter()
        .find(|p| p.key == "ship")
        .unwrap();
    assert_eq!(flow.cycle_start_tag_id, Some(flow.order[1].clone()));
    let imported_id = string(&imported["id"])?;
    command(
        &mut other,
        json!({"op":"resetSprints","ids":[imported_id],"tag":flow.order[1]}),
    )?;
    assert!(query::get(&other, imported_id)?.sprints.is_empty());
    command(&mut other, json!({"op":"removeTag","id":flow.order[1]}))?;
    let policy = groups::policies(&other)?
        .into_iter()
        .find(|p| p.key == "ship")
        .unwrap();
    assert!(policy.cycle && policy.cycle_start_tag_id.is_none());
    command(&mut other, json!({"op":"removeTag","id":flow.order[0]}))?;
    assert!(
        !groups::policies(&other)?
            .into_iter()
            .find(|p| p.key == "ship")
            .unwrap()
            .cycle
    );
    let invalid = open(&path, false)?;
    invalid.execute("UPDATE note_sessions SET markers='[{}]'", [])?;
    drop(invalid);
    assert!(transfer::receive(&mut other, &path, None).is_err());
    assert_eq!(query::info(&other, false)?["live"], 1);
    Ok(())
}

#[test]
fn archived_legacy_progress_and_duplicate_names_survive_upgrade_and_restore() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("library.sqlite3");
    let backup = dir.path().join("legacy.notesbackup");
    let mut c = create(&path, "library")?;
    let (id, empty, draft, done, review, due) = (uuid(), uuid(), uuid(), uuid(), uuid(), uuid());
    for (tag, name, group, kind) in [
        (&draft, "Draft", "Publication", "dynamic"),
        (&done, "Done", "Workflow", "dynamic"),
        (&review, "Review", "Workflow", "dynamic"),
        (&due, "Due", "Time", "temporal"),
    ] {
        command(
            &mut c,
            json!({"op":"tag","id":tag,"name":name,"group":group,"color":3,"policy":{"kind":kind}}),
        )?;
    }
    let mut original = note(&id);
    original["tagIds"] = json!([draft, review]);
    command(&mut c, json!({"op":"create","note":original}))?;
    command(&mut c, json!({"op":"create","note":note(&empty)}))?;
    let at = Utc::now().timestamp_millis() + 3600000;
    command(
        &mut c,
        json!({"op":"assign","ids":[id],"add":due,"deadline":{"dueAt":at,"mode":"countdown","finishTag":done}}),
    )?;
    command(&mut c, json!({"op":"archive","ids":[id,empty]}))?;
    remove_progress(&c)?;
    let old = query::get(&c, &id)?;
    transfer::export(&c, &backup, None)?;
    drop(c);
    let check = |db: &Connection| -> Result<()> {
        let n = query::get(db, &id)?;
        assert_eq!(
            n.tag_ids,
            [
                draft.clone(),
                review.clone(),
                due.clone(),
                "builtin:draft".into()
            ]
        );
        assert_eq!(n.content, old.content);
        assert_eq!(n.created_at, old.created_at);
        assert_eq!(n.updated_at, old.updated_at);
        assert_eq!(n.archived_at, old.archived_at);
        assert_eq!(json!(n.deadlines), json!(old.deadlines));
        assert_eq!(
            query::get(db, &empty)?.tag_ids,
            ["builtin:time", "builtin:todo", "builtin:draft"]
        );
        Ok(())
    };
    Library::new(path).with(|db| check(db))?;
    let mut restored = db();
    transfer::receive(
        &mut restored,
        &backup,
        Some(&dir.path().join("safety.notesbackup")),
    )?;
    check(&restored)
}

#[test]
fn running_session_survives_reopen_and_is_never_cloned() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("library.sqlite3");
    let mut c = create(&path, "library")?;
    let (id, custom) = (uuid(), uuid());
    let tag = "builtin:time";
    command(&mut c, json!({"op":"create","note":note(&id)}))?;
    let start = json!({"op":"timer","action":"start","ids":[id],"tag":tag});
    command(&mut c, start.clone())?;
    let first = query::get(&c, &id)?.timers[tag]["started"].clone();
    command(
        &mut c,
        json!({"op":"tag","name":"Schedule","id":custom,"group":"Clock","color":1,"policy":{"kind":"temporal"}}),
    )?;
    command(&mut c, json!({"op":"assign","ids":[id],"add":custom}))?;
    assert!(command(&mut c, json!({"op":"assign","ids":[id],"remove":tag})).is_err());
    let copy = command(&mut c, json!({"op":"duplicate","ids":[id]}))?;
    assert!(query::get(&c, string(&copy)?)?.timers.is_empty());
    drop(c);
    Library::new(path).with(|c| {
        assert_eq!(query::get(c, &id)?.timers[tag]["started"], first);
        let stop = json!({"op":"timer","action":"stop","ids":[id],"tag":tag,"started":first});
        command(c, stop.clone())?;
        command(c, start)?;
        assert!(command(c, stop).is_err());
        let versions = command(c, json!({"op":"toTemplate","ids":[id]}))?;
        command(c, json!({"op":"toNote","ids":[id],"versions":versions}))?;
        let log = command(c, json!({"op":"history","id":id,"tag":tag}))?;
        assert_eq!(log.as_array().unwrap().len(), 2);
        assert!(log[0]["ended"].is_null() && log[1]["ended"].is_number());
        Ok(())
    })
}

#[test]
fn two_windows_cannot_count_the_same_sprint_twice() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let library = Library::new(dir.path().join("windows.sqlite3"));
    let (id, doing, done) = (uuid(), uuid(), uuid());
    library.with(|c| {
        for (tag, name) in [(&doing, "Doing"), (&done, "Done")] {
            command(
                c,
                json!({"op":"tag","id":tag,"name":name,"group":"Flow","color":2,
                "policy":{"kind":"dynamic","cycle":true,"countSprints":true}}),
            )?;
        }
        let mut n = note(&id);
        n["tagIds"] = json!([done]);
        command(c, json!({"op":"create","note":n}))?;
        Ok(())
    })?;
    let gate = std::sync::Barrier::new(2);
    let advance = || {
        gate.wait();
        library
            .with(|c| command(c, json!({"op":"advance","ids":[id],"tag":done})))
            .is_ok()
    };
    std::thread::scope(|scope| {
        let first = scope.spawn(advance);
        let second = scope.spawn(advance);
        assert_ne!(first.join().unwrap(), second.join().unwrap());
    });
    library.with(|c| {
        command(c, json!({"op":"assign","ids":[id],"add":done}))?;
        command(c, json!({"op":"assign","ids":[id],"add":doing}))?;
        let n = query::get(c, &id)?;
        assert_eq!(n.sprints["flow"], 1);
        assert!(n.tag_ids.contains(&doing));
        Ok(())
    })
}

#[test]
fn planned_items_follow_notes_and_survive_transfer() -> Result<()> {
    let mut c = db();
    let id = uuid();
    let mut n = note(&id);
    assert!(command(&mut c, json!({"op":"get","id":id,"optional":true}))?.is_null());
    let overview = json!({"op":"overview","from":"2027-01-01","until":"2027-01-02"});
    n["content"] = json!({"type":"doc","content":[{"type":"taskList","content":[
        {"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph"},
        {"type":"taskList","content":[{"type":"taskItem","attrs":{"plan":"day:2027-01-01","checked":false},
        "content":[{"type":"paragraph","content":[{"type":"text","text":"Thử nghiệm"}]}]}]}]}]}]});
    command(&mut c, json!({"op":"create","note":n}))?;
    let rows = command(&mut c, overview.clone())?;
    assert_eq!(rows["tasks"].as_array().unwrap().len(), 1);
    assert_eq!(rows["scheduled"], json!([id]));
    assert_eq!(rows["projects"], json!([{"id":"quicknotes","total":1,"done":0}]));
    assert_eq!(rows["tasks"][0]["label"], "Thử nghiệm");
    assert_eq!(rows["tasks"][0]["ordinal"], 1);
    assert_eq!(rows["tasks"][0]["revision"], 1);
    let dir = tempfile::tempdir()?;
    c.execute("UPDATE planned_items SET label='broken'", [])?;
    assert!(transfer::export(&c, &dir.path().join("invalid.notesbackup"), None).is_err());
    command(&mut c, json!({"op":"rebuild"}))?;
    let selection = dir.path().join("plan.notes");
    let backup = dir.path().join("plan.notesbackup");
    transfer::export(&c, &selection, Some(std::slice::from_ref(&id)))?;
    transfer::export(&c, &backup, None)?;
    command(&mut c, json!({"op":"archive","ids":[id]}))?;
    let hidden = command(&mut c, overview.clone())?;
    assert_eq!(hidden["tasks"], json!([]));
    assert_eq!(hidden["scheduled"], json!([]));
    assert_eq!(hidden["projects"], json!([]));
    transfer::receive(&mut c, &backup, Some(&dir.path().join("before.notesbackup")))?;
    assert_eq!(command(&mut c, overview.clone())?["tasks"], rows["tasks"]);
    transfer::receive(&mut c, &selection, None)?;
    assert_eq!(command(&mut c, overview.clone())?["tasks"].as_array().unwrap().len(), 2);
    n["revision"] = json!(1);
    n["content"]["content"][0]["content"][0]["content"][1]["content"][0]["attrs"] =
        json!({"checked":true,"plan":"day:2027-01-01","finished":"2027-01-02"});
    command(&mut c, json!({"op":"save","note":n}))?;
    let finished = command(&mut c, overview.clone())?;
    assert_eq!(finished["tasks"].as_array().unwrap().len(), 1);
    assert_eq!(finished["projects"][0]["done"], 1);
    assert!(finished["scheduled"].as_array().unwrap().contains(&json!(id)));
    assert!(command(&mut c, json!({"op":"save","note":n})).is_err());
    n["revision"] = json!(2);
    n["content"]["content"][0]["content"][0]["content"][1]["content"][0]["attrs"]["plan"] = json!("day:2027-02-30");
    assert!(command(&mut c, json!({"op":"save","note":n})).is_err());
    assert_eq!(query::get(&c, &id)?.revision, 2);
    Ok(())
}
