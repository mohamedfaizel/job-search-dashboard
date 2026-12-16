import { fileNameOf } from './downloads';

describe('fileNameOf', () => {
  it('reads the name the API gave the file', () => {
    expect(
      fileNameOf(
        `attachment; filename="Ada_Resume.pdf"; filename*=UTF-8''Ada%20Resume%20%C3%96.pdf`,
        'resume.pdf',
      ),
    ).toBe('Ada Resume Ö.pdf');
    expect(fileNameOf('attachment; filename="Ada-Resume.pdf"', 'resume.pdf')).toBe(
      'Ada-Resume.pdf',
    );
    expect(fileNameOf(null, 'resume.pdf')).toBe('resume.pdf');
  });
});
