import './accent-picker.css';

type AccentTheme = 'light' | 'dark';

type AccentOption = {
  id: string;
  name: string;
  light: string;
  dark: string;
};

const accents: AccentOption[] = [
  { id: 'amber', name: 'Hổ phách', light: '#795312', dark: '#e8be6b' },
  { id: 'ocean', name: 'Đại dương', light: '#1d5e91', dark: '#79b9f1' },
  { id: 'teal', name: 'Ngọc lam', light: '#176a61', dark: '#75d6c6' },
  { id: 'leaf', name: 'Lá non', light: '#426b20', dark: '#a6d878' },
  { id: 'rose', name: 'Hoa hồng', light: '#a23d5b', dark: '#f39ab1' },
  { id: 'violet', name: 'Tím', light: '#6845a5', dark: '#c2a1ff' },
  { id: 'orange', name: 'Cam', light: '#a5461d', dark: '#f2a17a' },
  { id: 'slate', name: 'Xám xanh', light: '#536477', dark: '#a8bdd2' },
];

export function accentColor(
  id: string,
  theme: AccentTheme,
): string | undefined {
  if (id === 'amber') return undefined;
  return accents.find((accent) => accent.id === id)?.[theme];
}

type AccentPickerProps = {
  value: string;
  onChange: (id: string) => void;
  theme: AccentTheme;
};

export function AccentPicker({
  value,
  onChange,
  theme,
}: AccentPickerProps) {
  return (
    <fieldset className="accent-picker">
      <legend className="accent-picker__legend">Màu nhấn</legend>
      <div className="accent-picker__options">
        {accents.map((accent) => (
          <label className="accent-picker__option" key={accent.id}>
            <input
              checked={value === accent.id}
              name="accent"
              onChange={() => onChange(accent.id)}
              type="radio"
              value={accent.id}
            />
            <span
              aria-hidden="true"
              className="accent-picker__swatch"
              style={{ backgroundColor: accent[theme] }}
            />
            <span className="accent-picker__name">{accent.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
