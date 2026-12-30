import type { JSONContent } from '@tiptap/core';
import type { NoteDocument as Note,Tag,Folder } from '../src/types';

type Workspace={version:1;folders:Folder[];notes:Note[];tags:Tag[]};

const text = (value: string, bold = false): JSONContent => ({ type: 'text', text: value, ...(bold ? { marks: [{ type: 'bold' }] } : {}) });
const p = (value: string): JSONContent => ({ type: 'paragraph', content: [text(value)] });
const heading = (value: string): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] });
const task = (value: string, checked = false): JSONContent => ({ type: 'taskItem', attrs: { checked }, content: [p(value)] });

export function initialWorkspace(language = 'en'): Workspace {
  const t = (en:string,vi:string) => language === 'vi' ? vi : en;
  const now = new Date();
  const date = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const note = (id: string, title: string, folderId: string, days: number, content: JSONContent[], pinned = false): Note => {
    const doc: JSONContent = { type: 'doc', content };
    return { id, title, folderId, content: doc, preview: "",tagIds:[],revision:1, pinned, createdAt: date(days + 1), updatedAt: date(days), archivedAt:null };
  };
  return {
    version: 1,tags:[],
    folders: [
      {id:'quicknotes',name:'QuickNotes'},
      { id: 'notes', name: t('Notes', 'Ghi chú') },
      { id: 'personal', name: t('Personal', 'Cá nhân') },
      { id: 'ideas', name: t('Ideas', 'Ý tưởng') },
    ],
    notes: [
      note('welcome', t('A quiet space for ideas', 'Một khoảng yên cho ý tưởng'), 'notes', 0, [
        p(t('Some ideas just need a place to start. A half-written sentence, a reminder, or a small moment from your day.', 'Có những ý tưởng chỉ cần một chỗ để bắt đầu. Một câu viết dở, một việc cần nhớ, hay một điều nho nhỏ trong ngày.')),
        p(t('This is rs_notes. A private space for your notes, right on your machine.', 'Đây là rs_notes. Góc ghi chú riêng trên chiếc máy của bạn.')),
        heading(t('Just start writing.', 'Cứ viết thôi.')),
        p(t('Notes save automatically as you type. Use the toolbar to add headings, lists, checklists, or a table. Everything stays right here, even offline.', 'Ghi chú tự lưu khi bạn viết. Dùng thanh công cụ để thêm tiêu đề, danh sách, checklist hay một chiếc bảng. Mọi thứ ở ngay đây, kể cả khi không có mạng.')),
        { type: 'taskList', content: [
          task(t('Create your first note', 'Tạo một ghi chú đầu tiên'), true),
          task(t('Group ideas into a folder', 'Gom những ý tưởng vào một thư mục')),
          task(t('Take a few minutes to write what is on your mind', 'Dành vài phút để viết điều đang nghĩ')),
        ] },
        { type: 'blockquote', content: [p(t('It does not have to be great. Just start.', 'Không cần viết thật hay. Chỉ cần bắt đầu.'))] },
        heading(t('A few shortcuts', 'Một vài lối tắt')),
        { type: 'bulletList', content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [text('Ctrl + N', true), text(t(' — a fresh page for a new idea', ' — một trang mới cho ý tưởng mới'))] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [text('Ctrl + P / Ctrl + Shift + P', true), text(t(' — find what you wrote', ' — tìm lại điều đã viết'))] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [text('Ctrl + B / I / U', true), text(t(' — bold, italic, underline', ' — đậm, nghiêng, gạch chân'))] }] },
        ] },
        p(t('You can edit or delete these sample notes anytime.', 'Bạn có thể sửa hoặc xoá những ghi chú mẫu này bất cứ lúc nào.')),
      ], true),
      note('small-things', t('Small things', 'Những điều nho nhỏ'), 'personal', 0, [
        p(t('An unhurried morning. Coffee still warm. Open the window and let the sunlight in.', 'Một buổi sáng không vội. Cà phê còn ấm. Mở cửa sổ và để nắng vào.')),
        heading(t('Today I want to', 'Hôm nay mình muốn')),
        { type: 'taskList', content: [
          task(t('Take a walk around the neighborhood', 'Đi bộ một vòng quanh khu nhà')),
          task(t('Read ten more pages', 'Đọc thêm mười trang sách')),
          task(t('Call home', 'Gọi điện về nhà')),
        ] },
      ]),
      note('weekend', t('Weekend getaway', 'Cuối tuần, đi đâu đó'), 'personal', 1, [
        p(t('A short trip, no tight schedule. Bring a camera and a book.', 'Một chuyến đi ngắn, không cần lịch trình quá chặt. Mang theo máy ảnh và một cuốn sách.')),
        heading(t('Remember to pack', 'Nhớ mang theo')),
        { type: 'taskList', content: [
          task(t('Camera + spare battery', 'Máy ảnh + pin dự phòng')),
          task(t('Headphones', 'Tai nghe')),
          task(t('Current book', 'Cuốn sách đang đọc')),
          task(t('Light jacket', 'Áo khoác mỏng')),
        ] },
      ]),
      note('desk', t('New desk setup', 'Góc làm việc mới'), 'ideas', 3, [
        p(t('A bit cleaner. Fewer cables. A plant on the desk.', 'Gọn hơn một chút. Ít dây hơn một chút. Có một cái cây trên bàn.')),
        { type: 'bulletList', content: [
          { type: 'listItem', content: [p(t('Warm-light desk lamp', 'Đèn bàn ánh sáng ấm'))] },
          { type: 'listItem', content: [p(t('Small shelf for books and notebooks', 'Kệ nhỏ để sách và sổ tay'))] },
          { type: 'listItem', content: [p(t('Tidy up the cables', 'Sắp xếp lại dây cáp'))] },
        ] },
      ]),
    ],
  };
}
