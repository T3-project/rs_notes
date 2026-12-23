import type { JSONContent } from '@tiptap/core';
import type { Note, Workspace } from './types';

const text = (value: string, bold = false): JSONContent => ({ type: 'text', text: value, ...(bold ? { marks: [{ type: 'bold' }] } : {}) });
const p = (value: string): JSONContent => ({ type: 'paragraph', content: [text(value)] });
const heading = (value: string): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] });
const task = (value: string, checked = false): JSONContent => ({ type: 'taskItem', attrs: { checked }, content: [p(value)] });

export function initialWorkspace(): Workspace {
  const now = new Date();
  const date = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const note = (id: string, title: string, folderId: string, days: number, content: JSONContent[], plainText: string, pinned = false): Note => ({ id, title, folderId, content: { type: 'doc', content }, plainText, pinned, createdAt: date(days + 1), updatedAt: date(days), deletedAt: null });
  return {
    version: 1,
    folders: [{ id: 'notes', name: 'Ghi chú' }, { id: 'personal', name: 'Cá nhân' }, { id: 'ideas', name: 'Ý tưởng' }],
    notes: [
      note('welcome', 'Một khoảng yên cho ý tưởng', 'notes', 0, [
        p('Có những ý tưởng chỉ cần một chỗ để bắt đầu. Một câu viết dở, một việc cần nhớ, hay một điều nho nhỏ trong ngày.'),
        p('Đây là rs_notes. Góc ghi chú riêng trên chiếc máy của bạn.'),
        heading('Cứ viết thôi.'),
        p('Ghi chú tự lưu khi bạn viết. Dùng thanh công cụ để thêm tiêu đề, danh sách, checklist hay một chiếc bảng. Mọi thứ ở ngay đây, kể cả khi không có mạng.'),
        { type: 'taskList', content: [task('Tạo một ghi chú đầu tiên', true), task('Gom những ý tưởng vào một thư mục'), task('Dành vài phút để viết điều đang nghĩ')] },
        { type: 'blockquote', content: [p('Không cần viết thật hay. Chỉ cần bắt đầu.')] },
        heading('Một vài lối tắt'),
        { type: 'bulletList', content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [text('Ctrl + N', true), text(' — một trang mới cho ý tưởng mới')] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [text('Ctrl + Shift + F', true), text(' — tìm lại điều đã viết')] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [text('Ctrl + B / I / U', true), text(' — đậm, nghiêng, gạch chân')] }] },
        ] },
        p('Bạn có thể sửa hoặc xoá những ghi chú mẫu này bất cứ lúc nào.'),
      ], 'Có những ý tưởng chỉ cần một chỗ để bắt đầu. Đây là rs_notes. Góc ghi chú riêng trên chiếc máy của bạn. Cứ viết thôi. Ghi chú tự lưu khi bạn viết. Tạo một ghi chú đầu tiên. Gom những ý tưởng vào một thư mục. Không cần viết thật hay. Chỉ cần bắt đầu. Ctrl N Ctrl Shift F.', true),
      note('small-things', 'Những điều nho nhỏ', 'personal', 0, [
        p('Một buổi sáng không vội. Cà phê còn ấm. Mở cửa sổ và để nắng vào.'),
        heading('Hôm nay mình muốn'),
        { type: 'taskList', content: [task('Đi bộ một vòng quanh khu nhà'), task('Đọc thêm mười trang sách'), task('Gọi điện về nhà')] },
      ], 'Một buổi sáng không vội. Cà phê còn ấm. Hôm nay mình muốn đi bộ, đọc sách và gọi điện về nhà.'),
      note('weekend', 'Cuối tuần, đi đâu đó', 'personal', 1, [
        p('Một chuyến đi ngắn, không cần lịch trình quá chặt. Mang theo máy ảnh và một cuốn sách.'),
        heading('Nhớ mang theo'),
        { type: 'taskList', content: [task('Máy ảnh + pin dự phòng'), task('Tai nghe'), task('Cuốn sách đang đọc'), task('Áo khoác mỏng')] },
      ], 'Một chuyến đi ngắn, không cần lịch trình quá chặt. Mang theo máy ảnh và một cuốn sách.'),
      note('desk', 'Góc làm việc mới', 'ideas', 3, [
        p('Gọn hơn một chút. Ít dây hơn một chút. Có một cái cây trên bàn.'),
        { type: 'bulletList', content: [
          { type: 'listItem', content: [p('Đèn bàn ánh sáng ấm')] },
          { type: 'listItem', content: [p('Kệ nhỏ để sách và sổ tay')] },
          { type: 'listItem', content: [p('Sắp xếp lại dây cáp')] },
        ] },
      ], 'Gọn hơn một chút. Ít dây hơn một chút. Có một cái cây trên bàn. Đèn bàn, kệ sách và dây cáp.'),
    ],
  };
}
