import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { doubleHelpIcons } from './helpIcons';

const SRC = join(__dirname, '..');

function pages(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) pages(path, out);
    else if (name.endsWith('.tsx') && !/\.(test|stories)\.tsx$/.test(name)) out.push(path);
  }
  return out;
}

describe('one ⓘ per place', () => {
  it('finds no two ⓘ side by side anywhere in the web app', () => {
    const found = pages(SRC).flatMap((file) =>
      doubleHelpIcons(readFileSync(file, 'utf8'), file).map(
        (line) => `${relative(SRC, file)}:${line}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it('catches an InfoTip next to a GuideTip', () => {
    expect(
      doubleHelpIcons(
        'const a = <h2>Title <InfoTip label="a" text="b" />\n<GuideTip id="x" /></h2>;',
      ),
    ).toEqual([1]);
  });

  it('counts icons that show only sometimes, and inside a fragment', () => {
    expect(
      doubleHelpIcons(
        'const a = <p>{on && <HelpInfo label="a" />}<>{x ? <InfoTip /> : null}</></p>;',
      ),
    ).toEqual([1]);
  });

  it('lets one of two sides show, a GuideTip with words, and icons in different places', () => {
    expect(
      doubleHelpIcons('const a = <p>Wait <InfoTip /> <select /> Limit <InfoTip /></p>;'),
    ).toEqual([]);
    expect(doubleHelpIcons('const a = <p>{on ? <InfoTip /> : <GuideTip id="x" />}</p>;')).toEqual(
      [],
    );
    expect(
      doubleHelpIcons('const a = <p><InfoTip /><GuideTip id="x">Add a key</GuideTip></p>;'),
    ).toEqual([]);
    expect(
      doubleHelpIcons(
        'const a = <div><p><InfoTip /></p><p><GuideTip id="x" /></p>{n + 1}{}</div>;',
      ),
    ).toEqual([]);
  });
});
