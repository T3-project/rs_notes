# Cài rs_notes trên Arch Linux x86_64

Kho [t3] dùng chung cho các ứng dụng T3, theo kênh rolling. Đối chiếu fingerprint `EB2A222EDC43DDBF276A0DAF99BBEA16A5241423` qua kênh độc lập trước khi tin cậy khóa.

- Cài mới theo [hướng dẫn T3 Packages](https://github.com/T3-project/packages/blob/main/docs/ARCH_INSTALL.md).
- Nếu đã có [rs-notes], dùng [hướng dẫn chuyển kho](https://github.com/T3-project/packages/blob/main/docs/MIGRATION.md). Giữ nguyên tên gói, identifier dev.moc.notes và thư mục Markdown. Không gỡ ứng dụng trước khi chuyển.
- Chỉ bật một kho cung cấp rs-notes. Bản Arch chưa ký trong Release ứng dụng là đầu vào cho kho trung tâm. Dùng kho [t3] để nhận gói có chữ ký.

## Cài, cập nhật và gỡ

```bash
sudo pacman -Syu rs-notes
sudo pacman -Syu
sudo pacman -Rns rs-notes
```

Dòng đầu dùng khi cài. Dòng thứ hai dùng cho các lần cập nhật. Chỉ chạy dòng cuối khi muốn gỡ. Gói không có script xóa dữ liệu người dùng. Thư mục Markdown đã chọn và dữ liệu ứng dụng `dev.moc.notes` vẫn còn. Xóa khối cấu hình kho nếu ngừng sử dụng.

## Xử lý sự cố và quay lại phiên bản trước

- **404** trên `t3.db` thường do Pages chưa deploy, URL sai hoặc chưa ký gói. Tạm bỏ khối cấu hình nếu kho đang cản trở cập nhật hệ thống. Khi kho đã hoạt động, chạy `sudo pacman -Syyu` một lần nếu database cũ trỏ tới gói hết thời gian lưu.
- **Unknown trust / invalid signature**. Kiểm tra giờ hệ thống và xác minh lại fingerprint độc lập. Dừng cài khi chữ ký sai. SHA256 chỉ kiểm tra nội dung so với danh sách băm. Giữ nguyên yêu cầu chữ ký.
- **Rollback**. Sao lưu ghi chú, đóng ứng dụng và chọn đúng bản cũ trong cache hoặc tải cặp gói và `.sig` từ [Releases](https://github.com/T3-project/packages/releases). Ví dụ sau dùng tên minh họa. Chỉ cài sau khi xác nhận khóa ký đã tin cậy.

```bash
pkg=rs-notes-0.1.7.42-1-x86_64.pkg.tar.zst
sudo pacman-key --verify "$pkg.sig" "$pkg" && sudo pacman -U "./$pkg"
```

Lần `-Syu` kế tiếp sẽ chọn bản mới hơn. Nếu cần tạm giữ bản cũ, dùng `sudo pacman -Syu --ignore rs-notes` trong thời gian khắc phục và kiểm tra tương thích thư viện. Stable chỉ được phát hành trên GitHub Releases. Bỏ khối kho rolling nếu muốn ở lại stable.

Tham khảo [pacman.conf](https://man.archlinux.org/man/pacman.conf.5.en) và [pacman-key](https://man.archlinux.org/man/pacman-key.8.en).
