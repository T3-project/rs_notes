import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { MathRequest } from '../lib/math-nodes';
import { Plugin, PluginKey, NodeSelection, TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import type { Editor } from '@tiptap/core';
import { Sigma, X } from 'lucide-react';
import { t } from '../lib/i18n';
import { latexLimit, selectedFormula, validLatex } from '../lib/math-nodes';
import { renderFormula } from '../lib/math-render';
import './math.css';

const symbolGroups = [
  [
    'Common',
    'Thường dùng',
    '± × ÷ ≠ ≈ ≤ ≥ ∞ √ ∑ ∏ ∫ π ∆ θ α β λ μ σ Ω ° ∠ ⊥ ∥ ∈ ∉ ⊂ ∪ ∩ ∅ ∀ ∃ ⇒ ⇔ → ² ³ ½ ¼',
  ],
  ['Operators', 'Phép toán', '+ − × ÷ ± ∓ · ∗ ∙ ∘ √ ∛ ∜ ∑ ∏ ∐ ∫ ∬ ∭ ∮ ∂ ∇ ∆ ∞ ⊕ ⊖ ⊗ ⊘ ⊙ % ‰ ‱ ! ∣ ∤ ⌊ ⌋ ⌈ ⌉'],
  [
    'Relations',
    'So sánh',
    '= ≠ ≡ ≢ ≈ ≉ ≃ ≅ ≇ ∼ ≁ ∝ < > ≤ ≥ ≪ ≫ ≲ ≳ ≮ ≯ ≰ ≱ ≺ ≻ ≼ ≽ ∥ ∦ ⊥ ∠ ∟ ∡ △ ▽ □ ◇ ○ ° ′ ″',
  ],
  [
    'Sets & logic',
    'Tập hợp & logic',
    'ℕ ℤ ℚ ℝ ℂ ℙ ∅ ∈ ∉ ∋ ⊂ ⊃ ⊆ ⊇ ⊄ ⊅ ⊊ ⊋ ∪ ∩ ∖ ∁ ∀ ∃ ∄ ∧ ∨ ¬ ⊤ ⊥ ⊢ ⊨ ∴ ∵ ⇒ ⇔ → ↦ ↔ ⇍',
  ],
  [
    'Greek',
    'Hy Lạp',
    'α β γ δ ε ζ η θ ι κ λ μ ν ξ ο π ρ σ τ υ φ χ ψ ω Α Β Γ Δ Ε Ζ Η Θ Ι Κ Λ Μ Ν Ξ Ο Π Ρ Σ Τ Υ Φ Χ Ψ Ω ϕ ϵ ϑ ϖ ϱ ς',
  ],
  [
    'Scripts & fractions',
    'Chỉ số & phân số',
    '⁰ ¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ⁺ ⁻ ⁼ ⁽ ⁾ ⁿ ⁱ ₀ ₁ ₂ ₃ ₄ ₅ ₆ ₇ ₈ ₉ ₊ ₋ ₌ ₍ ₎ ₐ ₑ ₓ ¼ ½ ¾ ⅓ ⅔ ⅕ ⅖ ⅗ ⅘ ⅙ ⅚ ⅛ ⅜ ⅝ ⅞',
  ],
  ['Arrows', 'Mũi tên', '← → ↑ ↓ ↔ ↕ ↖ ↗ ↘ ↙ ⇐ ⇒ ⇑ ⇓ ⇔ ⇕ ⟶ ⟵ ⟷ ⟹ ⟸ ⟺ ↦ ↤ ↪ ↩ ⇌ ⇄ ⤴ ⤵'],
] as const;

// Each example doubles as a working snippet. Select its first operand for immediate replacement.
const snippets = [
  ['Fraction', 'Phân số', 'a/b', '\\frac{a}{b}', 'a'],
  ['Power', 'Lũy thừa', 'xⁿ', 'x^{n}', 'x'],
  ['Subscript', 'Chỉ số dưới', 'xᵢ', 'x_{i}', 'x'],
  ['Square root', 'Căn bậc hai', '√x', '\\sqrt{x}', 'x'],
  ['Nth root', 'Căn bậc n', 'ⁿ√x', '\\sqrt[n]{x}', 'x'],
  ['Limit', 'Giới hạn', 'lim', '\\lim_{x \\to 0} f(x)', 'f(x)'],
  ['Sum', 'Tổng', '∑', '\\sum_{i=1}^{n} x_i', 'x_i'],
  ['Product', 'Tích', '∏', '\\prod_{i=1}^{n} x_i', 'x_i'],
  ['Integral', 'Tích phân', '∫', '\\int_{a}^{b} f(x)\\,dx', 'f(x)'],
  ['Vector', 'Vectơ', '→', '\\vec{a}', 'a'],
  ['Matrix', 'Ma trận', '[⋯]', '\\begin{bmatrix}a & b \\\\ c & d\\end{bmatrix}', 'a & b'],
  ['Cases', 'Hệ phương trình', '{⋯', '\\begin{cases}x+y=2 \\\\ x-y=0\\end{cases}', 'x+y=2'],
] as const;

const key = new PluginKey('inline-math');
export default function MathDialog({ editor, request, onClose }: { editor: Editor; request: MathRequest; onClose: () => void }) {
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.className = 'math-widget';
    el.contentEditable = 'false';
    return el;
  });
  const field = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => ({ node: selectedFormula(editor), state: editor.state }));
  const editing = !!initial.node;
  const [formula, setFormula] = useState(!initial.state.selection.$from.parent.type.spec.code);
  const [display, setDisplay] = useState(initial.node?.type.name === 'mathBlock');
  const { from, to, $from } = initial.state.selection;
  const [source, setSource] = useState<string>(initial.node?.attrs.latex ?? request.source ??
    initial.state.doc.textBetween(from,to,' ').slice(0,latexLimit));
  const [group, setGroup] = useState(0);
  const [valid, setValid] = useState(false);
  const [error, setError] = useState('');
  const latex = source.trim();
  const code = initial.state.selection.$from.parent.type.spec.code;

  useLayoutEffect(() => {
    const pos = $from.parent.isTextblock ? $from.after() : to;
    const widget = Decoration.widget(pos,host,{stopEvent:()=>true,ignoreSelection:true});
    const decorations = DecorationSet.create(initial.state.doc,[widget]);
    editor.registerPlugin(new Plugin({key, props:{
      decorations: state=>state.doc===initial.state.doc ? decorations : null
    }}));
    const changed = () => { if(editor.state.doc!==initial.state.doc) onClose(); };
    editor.on('update',changed);
    host.scrollIntoView({block:'nearest'});
    if(request.snippet !== undefined) {
      const snippet = snippets[request.snippet];
      addSnippet(snippet[3],snippet[4]);
    }
    return () => {
      editor.off('update',changed);
      if(!editor.isDestroyed) editor.unregisterPlugin(key);
    };
  }, [editor,host,initial]);
  useLayoutEffect(() => {
    if (formula) field.current?.focus();
  }, [formula]);
  useLayoutEffect(() => {
    if (!formula || !preview.current) return;
    preview.current.replaceChildren();
    setValid(validLatex(latex) && renderFormula(preview.current, latex, display));
  }, [formula, latex, display]);

  function close() {

    onClose();
    if (!editor.isDestroyed) editor.view.focus();
  }
  function insert(symbol?: string) {
    if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== initial.state.doc) {
      setError(t('Note changed. Reopen Math.', 'Ghi chú đã thay đổi. Hãy mở lại Toán học.'));
      return;
    }
    const { from, to } = initial.state.selection;
    // A dialog action is one undo step even when two edits are close together.
    if (!symbol && (!valid || code)) return;
    editor.view.dispatch(closeHistory(editor.state.tr));
    if (symbol) {
      editor.view.dispatch(editor.state.tr.insertText(symbol, from, to).scrollIntoView());
    } else {
      const type = display ? 'mathBlock' : 'mathInline';
      const inserted = editor
        .chain()
        .insertContentAt({ from, to }, { type, attrs: { latex } })
        .command(({ tr, state }) => {
          // ProseMirror may select a new block atom. Leave a typing position after it.
          const sel = tr.selection;
          if (display && sel instanceof NodeSelection && sel.node.type.name === 'mathBlock') {
            const after = sel.to;
            if (!sel.$to.nodeAfter?.isTextblock) {
              tr.insert(after, state.schema.nodes.paragraph.create());
            }
            tr.setSelection(TextSelection.create(tr.doc, after + 1));
          }
          return true;
        })
        .run();
      if (!inserted) {
        setError(t('Cannot insert here.', 'Không thể chèn tại đây.'));
        return;
      }
    }
    editor.view.dispatch(closeHistory(editor.state.tr));
    close();
  }
  function addSnippet(text: string, operand: string) {
    const input = field.current!;
    const { selectionStart: start, selectionEnd: end } = input;
    if (source.length - (end - start) + text.length > latexLimit) return;
    setSource(source.slice(0, start) + text + source.slice(end));
    const offset = start + text.indexOf(operand, text.match(/^\\[a-zA-Z]+/)?.[0].length ?? 0);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(offset, offset + operand.length);
    });
  }

  return createPortal(
    <section role="group"
      className="math-dialog"
      aria-label={t('Math', 'Toán học')}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.stopPropagation();
        if(event.key==='Escape') { event.preventDefault(); close(); }
        if(event.key==='Tab' && event.target===field.current && source) {
          const input=field.current!;
          // Ignore macro names and environment names while preserving their offsets.
          const operands=source.replace(/\\(?:begin|end)\{[^}]*\}|\\[a-zA-Z]+/g,word=>' '.repeat(word.length));
          const parts=Array.from(operands.matchAll(/[a-zA-Z0-9]+/g));
          const part=event.shiftKey ? parts.reverse().find(p=>p.index!<input.selectionStart)
            : parts.find(p=>p.index!>=input.selectionEnd);
          if(part) {
            event.preventDefault();
            input.setSelectionRange(part.index!,part.index!+part[0].length);
          }
        }
        if (formula && (event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          insert();
        }
      }}
    >
      <header>
        <Sigma size={19} />
        <strong>{editing ? t('Edit formula', 'Sửa công thức') : t('Math', 'Toán học')}</strong>
        <button type="button" className="math-close" aria-label={t('Close', 'Đóng')} onClick={close}>
          <X size={17} />
        </button>
      </header>
      {!editing && (
        <div className="math-tabs">
          <button aria-pressed={!formula} onClick={() => setFormula(false)}>
            {t('Symbols', 'Ký tự')}
          </button>
          <button aria-pressed={formula} disabled={code} onClick={() => setFormula(true)}>
            {t('Formula', 'Công thức')}
          </button>
        </div>
      )}
      {!formula ? (
        <>
          <div className="math-groups">
            {symbolGroups.map(([en, vi], i) => (
              <button key={en} aria-pressed={group === i} onClick={() => setGroup(i)}>
                {t(en, vi)}
              </button>
            ))}
          </div>
          <div className="math-grid">
            {symbolGroups[group][2].split(' ').map((symbol) => (
              <button key={symbol} onClick={() => insert(symbol)}>
                {symbol}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="math-options">
            <label htmlFor="math-source">LaTeX</label>
            <div className="math-switch">
              <button aria-pressed={!display} onClick={() => setDisplay(false)}>
                {t('Inline', 'Trong dòng')}
              </button>
              <button aria-pressed={display} onClick={() => setDisplay(true)}>
                {t('Separate line', 'Dòng riêng')}
              </button>
            </div>
          </div>
          <div className="math-snippets">
            {snippets.map(([en, vi, icon, snippet, operand]) => (
              <button
                key={en}
                title={t(en, vi)}
                aria-label={t(en, vi)}
                onClick={() => addSnippet(snippet, operand)}
              >
                {icon}
              </button>
            ))}
          </div>
          <textarea
            id="math-source"
            ref={field}
            rows={3}
            value={source}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            maxLength={latexLimit}
            placeholder={'x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}'}
            onChange={(event) => setSource(event.target.value)}
          />
          <div className="math-preview" aria-label={t('Preview', 'Xem trước')} aria-live="polite">
            <div ref={preview} hidden={!valid} />
            {!latex
              ? t('Formula preview', 'Xem trước công thức')
              : !valid && (
                  <span role="alert">{t('Check the LaTeX syntax.', 'Kiểm tra lại cú pháp LaTeX.')}</span>
                )}
          </div>
          <footer>
            <button onClick={close} title="Esc">{t('Cancel', 'Hủy')}</button>
            <button className="math-apply" disabled={!valid} onClick={() => insert()} title="Ctrl + Enter">
              {editing ? t('Update', 'Cập nhật') : t('Insert formula', 'Chèn công thức')}
            </button>
          </footer>
        </>
      )}
      {error && <span role="alert">{error}</span>}
    </section>, host
  );
}
