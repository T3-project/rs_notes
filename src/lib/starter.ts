import type { JSONContent } from '@tiptap/core';
import type { FolderIconId } from '../components/FolderIcon';
import type { Folder, LibraryInfo, Tag, TagGroup, TagKind } from '../types';
import { t } from './i18n';
import { newNote } from './model';
import { builtin, groupKey } from './tag-groups';

type FolderItem = Folder & { op: 'folder' };
type TagItem = Tag & { op: 'tag'; policy?: TagGroup };
type Entry = [name: string, color: number, description?: string, shade?: number];

function guide(folders: Folder[]): JSONContent {
  const text = (value: string, bold = false) => ({
    type: 'text', text: value, ...(bold && { marks: [{ type: 'bold' }] }),
  });
  const paragraph = (value: string) => ({ type: 'paragraph', content: [text(value)] });
  const heading = (value: string) => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] });
  return { type: 'doc', content: [
    paragraph(t(
      'Press Ctrl+N to capture an idea. Give it a title, then press Enter to start writing. Notes saves your work on this device as you type.',
      'Nhấn Ctrl+N để ghi nhanh một ý tưởng. Đặt tiêu đề rồi nhấn Enter để viết nội dung. Notes tự lưu trên máy khi bạn gõ.',
    )),
    heading(t('Where to put a note', 'Chọn nơi lưu ghi chú')),
    paragraph(t(
      'Select a folder to see its notes. New notes go there. From All notes they go to QuickNotes. Use Ctrl+\\ to switch between names and icons.',
      'Chọn một thư mục để xem và tạo ghi chú trong đó. Từ Tất cả ghi chú, ghi chú mới vào QuickNotes. Dùng Ctrl+\\ để thu gọn hoặc mở rộng cột thư mục.',
    )),
    { type: 'bulletList', content: folders.map(f => ({
      type: 'listItem', content: [{ type: 'paragraph', content: [text(f.name, true), text(' — ' + f.description)] }],
    })) },
    heading(t('Choose a status, time and labels', 'Chọn trạng thái, thời gian và thẻ')),
    paragraph(t(
      'Use Status and Time directly on the note. Try /start, /milestone First draft and /stop to time your work. Use /next to advance a state.',
      'Chọn Trạng thái và Thời gian ngay trên ghi chú. Thử /start, /milestone Bản nháp đầu và /stop để theo dõi thời gian. Dùng /next để chuyển bước.',
    )),
    paragraph(t(
      'Time · Click Review to choose a date or a duration like 2h or 3d. Choose a completion state or mark it complete manually. There is no date set on this guide yet.',
      'Thời gian · Bấm Review để chọn ngày giờ hoặc khoảng thời gian như 2h hay 3d. Chọn trạng thái hoàn thành hoặc tự đánh dấu xong. Ghi chú hướng dẫn này chưa đặt hạn.',
    )),
    paragraph(t(
      'Status · Click the arrow beside Ready to advance to In Progress. Click the name to choose another state. Each group has one state per note and stops at its last step.',
      'Trạng thái · Bấm mũi tên cạnh Ready để sang In Progress. Bấm tên thẻ để chọn trạng thái khác. Mỗi nhóm chỉ có một trạng thái trên mỗi ghi chú và dừng ở bước cuối.',
    )),
    paragraph(t(
      'Tags · Use the tag button to add labels such as Guide and Technology together. Right-click a tag to replace or remove it. In the Tags panel, click a tag to filter the current list.',
      'Thẻ · Dùng nút gắn thẻ để thêm nhiều nhãn như Guide và Technology. Nhấp phải vào thẻ để đổi hoặc gỡ. Bấm thẻ ở cột Thẻ để lọc danh sách đang xem.',
    )),
    heading(t('Find and connect ideas', 'Tìm và liên kết ý tưởng')),
    paragraph(t(
      'Press Ctrl+F to find text here or Ctrl+Shift+F for all active notes. Ctrl+P opens recent notes and finds titles. In Ctrl+Shift+P, try note deadline:soon or create folder "Reading". Tab completes a suggestion and Enter runs it.',
      'Ctrl+F tìm trong bài, Ctrl+Shift+F tìm nội dung mọi ghi chú đang dùng. Ctrl+P mở bài gần đây và tìm tiêu đề. Bấm Ctrl+Shift+P rồi thử note deadline:soon hoặc create folder "Đọc sách". Tab điền gợi ý, Enter thực thi.',
    )),
    paragraph(t(
      'Type / at the start of a paragraph for quick inserts such as /check, /h2, /table 4x3 or /math. Press Ctrl+Enter to insert a formula. Type [[ to link a note. Select text to format it.',
      'Gõ / ở đầu đoạn để chèn nhanh bằng /check, /h2, /bang 4x3 hoặc /math. Nhấn Ctrl+Enter để chèn công thức. Gõ [[ để liên kết ghi chú. Chọn văn bản rồi dùng thanh công cụ để định dạng.',
    )),
    heading(t('Organize and reuse', 'Sắp xếp và dùng lại')),
    paragraph(t(
      'Ctrl-click to select several notes or Shift-click to select a range. Drag them to a folder or right-click the destination and choose Move selection here. Undo is available in the notification.',
      'Giữ Ctrl khi bấm để chọn nhiều ghi chú hoặc Shift để chọn một dải. Kéo vào thư mục, hoặc nhấp phải thư mục đích rồi chọn Chuyển ghi chú đã chọn vào đây. Có thể hoàn tác từ thông báo.',
    )),
    paragraph(t(
      'Drag a note to Template note to turn it into a reusable template. Undo within 8 seconds. Try Journal {{date}}+1d in its title and {{time}} {{cursor}} in the body. Use the arrow next to New note in any folder or select Use template and choose the destination.',
      'Kéo bài vào Mẫu ghi chú để chuyển hẳn thành mẫu. Có thể hoàn tác trong 8 giây. Thử đặt tiêu đề Nhật ký {{date}}+1d và gõ {{time}} {{cursor}} trong bài. Bấm mũi tên cạnh Ghi chú mới ở thư mục đang xem hoặc bấm Dùng mẫu rồi chọn đích.',
    )),
  ] };
}

// Build additions only. Name collisions never change a user's existing tag
// policy, state order, descriptions or custom icons.
export function starterPack(info: Pick<LibraryInfo, 'folders' | 'tags'>) {
  const definitions: [string, FolderIconId, string][] = [
    ['QuickNotes', 'inbox', t('Quick capture', 'Ghi nhanh')],
    ['Home', 'home', t('Dashboard and map of content (MOC)', 'Trang tổng quan và mục lục (MOC)')],
    ['Projects', 'rocket', t('Projects with a finish line', 'Các dự án có điểm kết thúc')],
    ['Areas', 'sprout', t('Work, health, finances and life', 'Công việc, sức khỏe, tài chính, cuộc sống')],
    ['Knowledge', 'brain', t('Knowledge collected over time', 'Kiến thức tích lũy')],
    ['Resources', 'library', t('Documents, books and links', 'Tài liệu, sách và liên kết tham khảo')],
    ['Journal', 'calendar', t('Daily, weekly and monthly reflections', 'Nhật ký, tổng kết ngày, tuần, tháng')],
  ];
  const items: (FolderItem | TagItem)[] = [];
  const icons: Record<string, FolderIconId> = {};
  const folders = definitions.map(([name, icon, description]) => {
    const old = info.folders.find(f => groupKey(f.name) === groupKey(name));
    const id = old?.id ?? (name === 'QuickNotes' ? 'quicknotes' : crypto.randomUUID());
    if (!old || (id === 'quicknotes' && !old.description)) items.push({ op: 'folder', id, name, description });
    icons[id] = icon;
    return { id, name, description };
  });

  const usedNames = new Set(info.tags.filter(tag=>!builtin(tag.id)).map(tag => groupKey(tag.name)));
  const usedGroups = new Set(info.tags.map(tag => groupKey(tag.group)));
  const ids = new Map<string, string>();
  function fresh(name: string, used: Set<string>, suffix: string) {
    let value = name;
    for (let i = 1; used.has(groupKey(value)); i++) value = name + ' · ' + suffix + (i > 1 ? ' ' + i : '');
    used.add(groupKey(value));
    return value;
  }
  function add(kind: TagKind, label: string, entries: Entry[]) {
    const group = fresh(label, usedGroups, 'Notes');
    const order = entries.map(() => crypto.randomUUID());
    entries.forEach(([name, color, description, shade], i) => {
      const id = order[i];
      ids.set(name, id);
      items.push({
        op: 'tag', id, group, name: fresh(name, usedNames, label), color, description, shade,
        ...(kind !== 'static' && i === entries.length - 1 && {
          policy: { key: groupKey(group), kind, cycle: false, order },
        }),
      });
    });
  }
  add('temporal', 'Scheduling', [
    ['Start', 5, t('Start time', 'Thời điểm bắt đầu')],
    ['Due', 1, t('Target date', 'Hạn dự kiến')],
    ['Deadline', 0, t('Hard deadline', 'Hạn chót bắt buộc')],
  ]);
  add('temporal', 'Maintenance', [
    ['Review', 3, t('Review the content', 'Xem xét lại nội dung')],
    ['Revisit', 6, t('Return for further research', 'Quay lại nghiên cứu')],
    ['Follow-up', 2, t('Check progress', 'Theo dõi tiến độ')],
  ]);
  add('temporal', 'Learning Schedule', [
    ['Revision', 5, t('Revise a subject', 'Ôn tập kiến thức'), 16],
    ['Practice', 5, t('Practise a skill', 'Thực hành')],
  ]);
  add('temporal', 'Reminder', [
    ['Remind', 1, t('Personal reminder', 'Nhắc việc cá nhân')],
    ['Expiry', 0, t('Expiration time', 'Thời điểm hết hiệu lực')],
  ]);
  const states: Record<string, string[]> = {
    Workflow: ['Backlog', 'Ready', 'In Progress', 'In Review', 'Done'],
    Maturity: ['Seed', 'Developing', 'Evergreen'],
    Reading: ['Queued', 'Reading', 'Finished', 'Processed'],
    Learning: ['Unfamiliar', 'Learning', 'Practicing', 'Mastered'],
    Publication: ['Draft', 'Editing', 'Published'],
    Priority: ['Low', 'Normal', 'High', 'Critical'],
    Effort: ['XS', 'S', 'M', 'L', 'XL'],
    Confidence: ['Unverified', 'Plausible', 'Verified'],
  };
  for (const [group, names] of Object.entries(states)) {
    const colors = group === 'Priority' ? [3, 5, 1, 0] : [5, 5, 6, 1, 3];
    add('dynamic', group, names.map((name, i) => [name, i === names.length - 1 ? colors.at(-1)! : colors[i]]));
  }
  add('static', 'Domain', [['Technology', 5]]);
  add('static', 'Topic', [['Linux', 5, undefined, 16]]);
  add('static', 'Project', [['rs_notes', 6]]);
  add('static', 'Type', [['Guide', 3], ['Idea', 3]]);
  add('static', 'Work Item', [['Task', 1]]);
  add('static', 'Source', [['Book', 2]]);
  add('static', 'Structure', [['MOC', 5, undefined, 21]]);
  add('static', 'Context', [['Personal', 6]]);
  const note = newNote(folders[0].id);
  note.title = t('Welcome to Notes', 'Chào mừng đến với Notes');
  note.content = guide(folders);
  note.tagIds = ['Review', 'Ready', 'Guide'].map(name => ids.get(name)!);
  return { items, icons, note };
}
