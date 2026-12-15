/**
 * Expo's file system for tests: files live in a Map instead of on a phone. Tests can read what
 * was written (`fakeFiles`) and check copies and deletes.
 */
export const fakeFiles = new Map<string, Uint8Array | string>();

const join = (parts: (string | { uri: string })[]) =>
  parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');

export class Directory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  get exists() {
    return fakeFiles.has(`${this.uri}/`);
  }
  create() {
    fakeFiles.set(`${this.uri}/`, '');
  }
}

export class File {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split('/').pop() ?? '';
  }
  get type() {
    return this.name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream';
  }
  get exists() {
    return fakeFiles.has(this.uri);
  }
  create() {
    fakeFiles.set(this.uri, '');
  }
  delete() {
    fakeFiles.delete(this.uri);
  }
  copySync(target: File) {
    fakeFiles.set(target.uri, fakeFiles.get(this.uri) ?? 'picked');
  }
  write(content: Uint8Array | string) {
    fakeFiles.set(this.uri, content);
    return Promise.resolve();
  }
}

export const Paths = { cache: 'file:///cache' };
