import katex from 'katex';
import 'katex/dist/katex.min.css';

export function renderFormula(container: HTMLElement, latex: string, displayMode: boolean) {
  try {
    katex.render(latex, container, {
      displayMode,
      throwOnError: true,
      trust: false,
      maxExpand: 300,
      maxSize: 40,
      strict: 'ignore',
    });
    return true;
  } catch {
    // Keep imported expressions readable and editable even if KaTeX cannot render them.
    container.textContent = latex;
    return false;
  }
}
