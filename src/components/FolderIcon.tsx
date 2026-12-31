import {
  Inbox, Rocket, Sprout, Brain, Library, Globe, FlaskConical, Palette,
  BookOpen, Bookmark, BriefcaseBusiness, CalendarDays, Camera, Coffee, Folder, FolderCheck,
  FolderClock, FolderCode, FolderGit2, FolderHeart, FolderKanban, FolderOpen, GraduationCap,
  Heart, House, Lightbulb, ListTodo, Music, NotebookPen, Plane, Star, Wallet,
} from 'lucide-react';
import { t } from '../lib/i18n';

// Persist stable keys, independent of display order and language.
const icons = {
  folder: [Folder, 'Default', 'Mặc định'],
  open: [FolderOpen, 'Open folder', 'Thư mục mở'],
  favorite: [FolderHeart, 'Favorites', 'Yêu thích'],
  complete: [FolderCheck, 'Completed', 'Đã hoàn thành'],
  recent: [FolderClock, 'Recent', 'Gần đây'],
  projects: [FolderKanban, 'Projects', 'Dự án'],
  code: [FolderCode, 'Code', 'Mã nguồn'],
  git: [FolderGit2, 'Git repository', 'Kho Git'],
  home: [House, 'Home', 'Nhà'],
  work: [BriefcaseBusiness, 'Work', 'Công việc'],
  study: [GraduationCap, 'Study', 'Học tập'],
  reading: [BookOpen, 'Reading', 'Đọc sách'],
  journal: [NotebookPen, 'Journal', 'Nhật ký'],
  tasks: [ListTodo, 'Tasks', 'Việc cần làm'],
  calendar: [CalendarDays, 'Calendar', 'Lịch'],
  ideas: [Lightbulb, 'Ideas', 'Ý tưởng'],
  star: [Star, 'Star', 'Ngôi sao'],
  heart: [Heart, 'Heart', 'Trái tim'],
  bookmark: [Bookmark, 'Bookmark', 'Đánh dấu'],
  finance: [Wallet, 'Finance', 'Tài chính'],
  travel: [Plane, 'Travel', 'Du lịch'],
  photos: [Camera, 'Photos', 'Ảnh'],
  music: [Music, 'Music', 'Âm nhạc'],
  coffee: [Coffee, 'Coffee', 'Cà phê'],
  inbox: [Inbox, 'Inbox', 'Hộp thư đến'],
  rocket: [Rocket, 'Rocket', 'Tên lửa'],
  sprout: [Sprout, 'Growth', 'Mầm cây'],
  brain: [Brain, 'Knowledge', 'Kiến thức'],
  library: [Library, 'Resources', 'Tài liệu'],
  globe: [Globe, 'World', 'Thế giới'],
  science: [FlaskConical, 'Science', 'Khoa học'],
  art: [Palette, 'Art', 'Nghệ thuật'],
} as const;

export type FolderIconId = keyof typeof icons;
const choices = Object.keys(icons) as FolderIconId[];

export function readFolderIcons(value: unknown): Partial<Record<string, FolderIconId>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, id]) => typeof id === 'string' && id !== 'folder' && Object.hasOwn(icons, id))
  );
}

export function FolderIcon({ id = 'folder', size }: { id?: FolderIconId; size: number }) {
  const [Icon] = icons[id];
  return <Icon size={size} aria-hidden="true" />;
}

export function FolderIconPicker({ value, onChange }: {
  value: FolderIconId;
  onChange: (icon: FolderIconId) => void;
}) {
  const [, en, vi] = icons[value];
  return (
    <fieldset className="folder-icons">
      <legend>
        {t('Folder icon', 'Biểu tượng thư mục')}
        <span aria-hidden="true">{t(en, vi)}</span>
      </legend>
      <div className="folder-icon-grid">
        {choices.map((id) => {
          const [Icon, english, vietnamese] = icons[id];
          const name = t(english, vietnamese);
          return (
            <label key={id} data-hint-text={name}>
              <input
                type="radio"
                name="folder-icon"
                aria-label={name}
                value={id}
                checked={id === value}
                onChange={() => onChange(id)}
              />
              <Icon size={20} aria-hidden="true" />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
