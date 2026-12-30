use super::*;
fn note(id: &str) -> Value {
    json!({"id":id,"title":"Đề mục","createdAt":now(),"updatedAt":now(),"pinned":true,"folderId":QUICK,"content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Tiếng Việt nhiều dấu ".repeat(90)}]}]}})
}
fn db() -> Connection {
    let c = create(Path::new(":memory:"), "library").unwrap();
    c.execute_batch("PRAGMA trusted_schema=OFF").unwrap();
    c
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
