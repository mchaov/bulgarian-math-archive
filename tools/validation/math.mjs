import katex from 'katex';

// Preserve literal text and dollar signs. Only paired TeX delimiters mark formulas.
const commands = new Set((
  "frac dfrac tfrac sqrt binom vec overrightarrow overline underline widehat hat bar angle triangle parallel perp " +
  "cdot times div pm mp circ degree ast cap cup in notin subset subseteq emptyset setminus forall exists " +
  "le leq ge geq ne neq lt gt approx sim simeq equiv cong propto mid mod bmod pmod gcd lcm " +
  "left right big Big bigg Bigg lvert rvert vert lVert rVert lfloor rfloor lceil rceil langle rangle " +
  "infty sum prod lim min max log ln exp sin cos tan cot arcsin arccos arctan " +
  "implies iff Rightarrow Leftrightarrow rightarrow leftarrow to mapsto ldots cdots dots " +
  "alpha beta gamma delta epsilon varepsilon theta lambda mu pi rho sigma phi varphi omega Delta Sigma Omega " +
  "begin end text mathbb mathrm operatorname quad qquad displaystyle"
).split(" "));

export function verifyMath(value) {
  let start, end;
  for (const token of value.matchAll(/\\([()[\]])/g)) {
    const delimiter = token[1];
    if (!end && (delimiter === '(' || delimiter === '[')) {
      start = token.index + 2;
      end = delimiter === '(' ? ')' : ']';
      continue;
    }
    if (delimiter !== end) throw Error('Mismatched formula delimiters');
    const text = value.slice(start, token.index);
    if (!text.trim() || text.length > 2000 || /(^|[^\\])%|\\begin(?!\{(?:[bpvBV]?matrix|cases|aligned|gathered)\})/.test(text) ||
        [...text.matchAll(/\\([a-zA-Z]+|.)/g)].some(([, cmd]) => !commands.has(cmd) && !/^[\\{},;! :%|]$/.test(cmd))) {
      throw Error('Invalid or unsupported formula: ' + text.slice(0, 60));
    }
    katex.renderToString(text, { displayMode: end === ']', output: 'mathml', throwOnError: true,
      strict: 'error', maxExpand: 200, maxSize: 10, trust: false });
    end = undefined;
  }
  if (end) throw Error('Unclosed formula');
}
