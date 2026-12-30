use crate::storage::Result;
use lopdf::{dictionary, Document, Object};
use serde_json::Value;
use std::io::{Seek, Write};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::mpsc,
    time::Duration,
};
use tauri::WebviewWindow;
fn size(r: &Value) -> (f64, f64) {
    let (a, b) = if r["letter"] == true {
        (215.9, 279.4)
    } else {
        (210., 297.)
    };
    if r["landscape"] == true {
        (b, a)
    } else {
        (a, b)
    }
}
pub fn render(window: WebviewWindow, path: PathBuf, r: Value) -> Result<()> {
    let (tx, rx) = mpsc::channel::<std::result::Result<(), String>>();
    window.with_webview(move |wv| {
        #[cfg(target_os = "linux")]
        {
            use webkit2gtk::{PrintOperation, PrintOperationExt, SettingsExt, WebViewExt};
            let view = wv.inner();
            if let Some(s) = WebViewExt::settings(&view) {
                s.set_print_backgrounds(true)
            }
            let s = gtk::PrintSettings::new();
            s.set_printer("Print to File");
            let Ok(url) = tauri::Url::from_file_path(&path) else {
                let _ = tx.send(Err("Invalid path".into()));
                return;
            };
            s.set("output-uri", Some(url.as_str()));
            s.set("output-file-format", Some("pdf"));
            let page = gtk::PageSetup::new();
            let (w, h) = size(&r);
            let paper = gtk::PaperSize::new_custom("notes", "Notes", w, h, gtk::Unit::Mm);
            page.set_paper_size(&paper);
            s.set_paper_size(&paper);
            page.set_top_margin(0., gtk::Unit::Mm);
            page.set_bottom_margin(0., gtk::Unit::Mm);
            page.set_left_margin(0., gtk::Unit::Mm);
            page.set_right_margin(0., gtk::Unit::Mm);
            let op = PrintOperation::new(&view);
            op.set_page_setup(&page);
            op.set_print_settings(&s);
            let err = tx.clone();
            op.connect_failed(move |_, e| {
                let _ = err.send(Err(e.to_string()));
            });
            op.connect_finished(move |_| {
                let _ = tx.send(Ok(()));
            });
            op.print();
        }
        #[cfg(target_os = "windows")]
        {
            use webview2_com::{
                Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7},
                PrintToPdfCompletedHandler,
            };
            use windows::core::{Interface, HSTRING};
            let cb = tx.clone();
            // Tauri executes this closure on the owning WebView2 UI thread.
            let start = || -> windows::core::Result<()> {
                unsafe {
                    let web: ICoreWebView2_7 = wv.controller().CoreWebView2()?.cast()?;
                    let settings = wv
                        .environment()
                        .cast::<ICoreWebView2Environment6>()?
                        .CreatePrintSettings()?;
                    let (w, h) = size(&r);
                    settings.SetPageWidth(w / 25.4)?;
                    settings.SetPageHeight(h / 25.4)?;
                    settings.SetMarginTop(0.)?;
                    settings.SetMarginBottom(0.)?;
                    settings.SetMarginLeft(0.)?;
                    settings.SetMarginRight(0.)?;
                    settings.SetShouldPrintBackgrounds(true)?;
                    settings.SetShouldPrintHeaderAndFooter(false)?;
                    web.PrintToPdf(
                        &HSTRING::from(path.as_os_str()),
                        &settings,
                        &PrintToPdfCompletedHandler::create(Box::new(move |hr, ok| {
                            let _ = cb.send(if hr.is_ok() && ok {
                                Ok(())
                            } else {
                                Err("PDF failed".into())
                            });
                            Ok(())
                        })),
                    )
                }
            };
            if let Err(e) = start() {
                let _ = tx.send(Err(e.to_string()));
            }
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        {
            let _ = (wv, path, r);
            let _ = tx.send(Err("Unsupported system".into()));
        }
    })?;
    rx.recv_timeout(Duration::from_secs(120))??;
    Ok(())
}
// Each part is printed independently. Preserve page resources and restore links
// dropped by GTK's print backend using normalized rectangles from the print DOM.
pub fn merge(parts: &[(PathBuf, Value)], path: &Path) -> Result<()> {
    let mut file = PdfStream::new(path)?;
    let mut out = Document::with_version("1.7");
    let root = out.new_object_id();
    let mut starts = HashMap::new();
    let mut pages = vec![];
    let mut links = vec![];
    for (part_path, r) in parts {
        let mut part = Document::load(part_path)?;
        part.renumber_objects_with(out.max_id + 1);
        let ids: Vec<_> = part.get_pages().into_values().collect();
        if ids.is_empty() || r["pages"].as_u64().is_some_and(|n| n as usize != ids.len()) {
            return Err(format!(
                "Unexpected PDF pagination ({} pages, expected {})",
                ids.len(),
                r["pages"]
            )
            .into());
        }
        starts.insert(r["id"].as_str().unwrap_or(""), ids[0]);
        for link in r["links"].as_array().into_iter().flatten() {
            if let Some(id) = ids.get(link["page"].as_u64().unwrap_or_default() as usize) {
                links.push((*id, link, size(r)))
            }
        }
        for &id in &ids {
            let dict = part.get_object_mut(id)?.as_dict_mut()?;
            dict.set("Parent", root);
            dict.remove(b"Annots");
        }
        out.max_id = part.max_id;
        for id in &ids {
            out.objects
                .insert(*id, part.objects.remove(id).ok_or("Missing page")?);
        }
        for (id, object) in part.objects {
            if matches!(
                object.type_name(),
                Ok(b"XRef" | b"ObjStm" | b"Catalog" | b"Pages" | b"Linearized")
            ) {
                continue;
            }
            file.write(id, &object)?;
        }
        pages.extend(ids);
    }
    for (page, l, (w, h)) in links {
        let coord = |k: &str, scale: f64| -> f32 {
            (l[k].as_f64().unwrap_or_default() * scale * 72. / 25.4) as f32
        };
        let mut annot = dictionary! {"Type"=>"Annot","Subtype"=>"Link","Border"=>vec![0.into(),0.into(),0.into()],
        "Rect"=>vec![coord("x",w).into(),coord("y",h).into(),coord("right",w).into(),coord("top",h).into()]};
        let dest = l["to"].as_str().unwrap_or_default();
        if let Some(target) = starts.get(dest) {
            annot.set(
                "Dest",
                vec![Object::Reference(*target), Object::Name(b"Fit".to_vec())],
            );
        } else if dest.starts_with("https://") || dest.starts_with("http://") {
            annot.set(
                "A",
                dictionary! {"S"=>"URI","URI"=>Object::string_literal(dest)},
            );
        } else {
            continue;
        }
        let obj = out.add_object(annot);
        let d = out.get_object_mut(page)?.as_dict_mut()?;
        if !d.has(b"Annots") {
            d.set("Annots", Object::Array(vec![]))
        }
        d.get_mut(b"Annots")?.as_array_mut()?.push(obj.into());
    }
    let kids = pages.into_iter().map(Object::Reference).collect::<Vec<_>>();
    out.objects.insert(
        root,
        dictionary! {"Type"=>"Pages","Count"=>kids.len() as i64,"Kids"=>kids}.into(),
    );
    let catalog = out.add_object(dictionary! {"Type"=>"Catalog","Pages"=>root});
    for (id, object) in out.objects {
        file.write(id, &object)?
    }
    file.finish(catalog)
}
// Write each part's indirect objects immediately. Only page dictionaries,
// destination IDs and offsets live until all internal targets are known.
struct PdfStream {
    file: std::io::BufWriter<std::fs::File>,
    offsets: std::collections::BTreeMap<u32, (u64, u16)>,
}
impl PdfStream {
    fn new(path: &Path) -> Result<Self> {
        let mut file = std::io::BufWriter::new(std::fs::File::create_new(path)?);
        file.write_all(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")?;
        Ok(Self {
            file,
            offsets: Default::default(),
        })
    }
    fn write(&mut self, id: lopdf::ObjectId, value: &Object) -> Result<()> {
        let offset = self.file.stream_position()?;
        if offset >= 10_000_000_000 || self.offsets.insert(id.0, (offset, id.1)).is_some() {
            return Err("Invalid PDF offset or duplicate object".into());
        }
        writeln!(self.file, "{} {} obj", id.0, id.1)?;
        pdf_value(&mut self.file, value)?;
        writeln!(self.file, "\nendobj")?;
        Ok(())
    }
    fn finish(mut self, catalog: lopdf::ObjectId) -> Result<()> {
        let start = self.file.stream_position()?;
        let count = self.offsets.keys().next_back().ok_or("Empty PDF")? + 1;
        writeln!(self.file, "xref\n0 {count}\n0000000000 65535 f ")?;
        for key in 1..count {
            if let Some((at, gen)) = self.offsets.get(&key) {
                writeln!(self.file, "{at:010} {gen:05} n ")?
            } else {
                writeln!(self.file, "0000000000 00000 f ")?
            }
        }
        writeln!(
            self.file,
            "trailer\n<< /Size {count} /Root {} {} R >>\nstartxref\n{start}\n%%EOF",
            catalog.0, catalog.1
        )?;
        self.file.flush()?;
        Ok(())
    }
}
fn pdf_name(out: &mut dyn Write, name: &[u8]) -> std::io::Result<()> {
    out.write_all(b"/")?;
    for &b in name {
        if !(33..=126).contains(&b) || b"()<>[]{}/%#".contains(&b) {
            write!(out, "#{b:02X}")?
        } else {
            out.write_all(&[b])?
        }
    }
    Ok(())
}
fn pdf_dictionary(out: &mut dyn Write, dict: &lopdf::Dictionary) -> std::io::Result<()> {
    out.write_all(b"<<")?;
    for (key, value) in dict.iter() {
        pdf_name(out, key)?;
        out.write_all(b" ")?;
        pdf_value(out, value)?;
        out.write_all(b" ")?
    }
    out.write_all(b">>")
}
fn pdf_value(out: &mut dyn Write, v: &Object) -> std::io::Result<()> {
    match v {
        Object::Null => out.write_all(b"null"),
        Object::Boolean(x) => write!(out, "{x}"),
        Object::Integer(x) => write!(out, "{x}"),
        Object::Real(x) => write!(out, "{x}"),
        Object::Reference((id, gen)) => write!(out, "{id} {gen} R"),
        Object::Name(x) => pdf_name(out, x),
        Object::String(bytes, _) => {
            out.write_all(b"<")?;
            for b in bytes {
                write!(out, "{b:02x}")?
            }
            out.write_all(b">")
        }
        Object::Array(items) => {
            out.write_all(b"[")?;
            for item in items {
                pdf_value(out, item)?;
                out.write_all(b" ")?
            }
            out.write_all(b"]")
        }
        Object::Dictionary(dict) => pdf_dictionary(out, dict),
        Object::Stream(s) => {
            let mut dict = s.dict.clone();
            dict.set("Length", s.content.len() as i64);
            pdf_dictionary(out, &dict)?;
            out.write_all(b"\nstream\n")?;
            out.write_all(&s.content)?;
            out.write_all(b"\nendstream")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn can_merge_and_link_across_parts() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut parts = vec![];
        for id in ["a", "b"] {
            let path = dir.path().join(id);
            let mut doc = Document::with_version("1.7");
            let root = doc.new_object_id();
            let stream = doc.add_object(lopdf::Stream::new(dictionary! {}, b"q Q".to_vec()));
            let page=doc.add_object(dictionary!{"Type"=>"Page","Contents"=>stream,"Parent"=>root,"MediaBox"=>vec![0.into(),0.into(),595.into(),842.into()]});
            doc.objects.insert(
                root,
                dictionary! {"Type"=>"Pages","Count"=>1,"Kids"=>vec![page.into()]}.into(),
            );
            let catalog = doc.add_object(dictionary! {"Type"=>"Catalog","Pages"=>root});
            doc.trailer.set("Root", catalog);
            doc.save(&path)?;
            parts.push((
                path,
                serde_json::json!({"id":id,"pages":1,"links":[{"page":0,"to":"b"}]}),
            ));
        }
        let path = dir.path().join("out.pdf");
        merge(&parts, &path)?;
        let output = Document::load(&path)?;
        let pages = output.get_pages();
        assert_eq!(pages.len(), 2);
        assert_eq!(
            output.get_page_annotations(pages[&1])?[0]
                .get(b"Dest")?
                .as_array()?[0]
                .as_reference()?,
            pages[&2]
        );
        assert!(output.get_page_content(pages[&2])?.starts_with(b"q Q"));
        Ok(())
    }
}
