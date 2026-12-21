import { describe, expect, it } from 'vitest';
import { eventText } from '../src/lib/common/event-text';

describe('Preflight: eventText decodes named entities', () => {
  it('decodes Latin-1 letters and typographic punctuation', () => {
    expect(eventText.plain('Caf&eacute; &agrave; M&uuml;nchen, Espa&ntilde;a, Gar&ccedil;on, &Eacute;cole')).toBe('Café à München, España, Garçon, École');
    expect(eventText.plain('&lsquo;a&rsquo; &ldquo;b&rdquo; 1&ndash;2 x&mdash;y wait&hellip; &copy; 2026')).toBe('‘a’ “b” 1–2 x—y wait… © 2026');
  });

  it('keeps numeric entities and their range guard', () => {
    expect(eventText.plain('&#233;&#x1F600;')).toBe('é😀');
    expect(eventText.plain('&#x110000;')).toBe('&#x110000;');
    expect(eventText.plain('&unknownentity;')).toBe('&unknownentity;');
  });
});

describe('Preflight: eventText separates block tags', () => {
  it('does not glue text before a list to its first item', () => {
    expect(eventText.plain('Agenda<ul><li>Budget</li><li>Hiring</li></ul>Done')).toBe('Agenda Budget Hiring Done');
    expect(eventText.plain('Title<p>Body</p><div>Next</div><h2>Head</h2><table><tr><td>A</td><td>B</td></tr></table>x<br/>y')).toBe('Title Body Next Head A B x y');
    expect(eventText.includesText({ text: 'Agenda<ol><li>Budget</li></ol>', searchTerm: 'agenda budget' })).toBe(true);
  });

  it('keeps inline tags joined', () => {
    expect(eventText.plain('quar<b>terly</b>')).toBe('quarterly');
  });
});

describe('Preflight: eventText collapses whitespace in the search term', () => {
  it('matches a term with extra spaces, tabs or newlines', () => {
    expect(eventText.includesText({ text: 'Quarterly <b>review</b> of the roadmap', searchTerm: '  quarterly   review\n' })).toBe(true);
    expect(eventText.includesText({ text: 'Quarterly review', searchTerm: 'quarterly\treview' })).toBe(true);
    expect(eventText.includesText({ text: 'Quarterly review', searchTerm: 'quarterly roadmap' })).toBe(false);
  });
});
