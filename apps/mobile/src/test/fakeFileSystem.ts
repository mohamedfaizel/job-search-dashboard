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
  createFile(name: string) {
    if (Directory.broken) throw new Error('No access to this folder');
    return new File(this, name);
  }
  /** Set by a test: the folder picker was closed (null) or picks this folder. */
  static picked: string | null = 'content://downloads';
  /** Set by a test: writing into the picked folder fails, as when its access was taken back. */
  static broken = false;
  static pickDirectoryAsync() {
    const picked = Directory.picked;
    return picked === null
      ? Promise.reject(new Error('Cancelled'))
      : Promise.resolve(new Directory(picked));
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
  textSync() {
    const content = fakeFiles.get(this.uri);
    return typeof content === 'string' ? content : '';
  }
  write(content: Uint8Array | string) {
    fakeFiles.set(this.uri, content);
    return Promise.resolve();
  }
}

export const Paths = { cache: 'file:///cache', document: 'file:///docs' };
