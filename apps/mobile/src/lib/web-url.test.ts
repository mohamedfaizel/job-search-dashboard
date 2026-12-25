import { webUrlFrom } from './web-url';

describe('webUrlFrom', () => {
  it('uses the .env address when there is one', () => {
    expect(webUrlFrom('http://x:3000/graphql', 'https://jobs.example.com/')).toBe(
      'https://jobs.example.com',
    );
  });

  it('drops api. on a server, because the website is on the main domain', () => {
    expect(webUrlFrom('https://api.example.com/graphql', undefined)).toBe('https://example.com');
  });

  it('uses the website port on your computer', () => {
    expect(webUrlFrom('http://192.168.1.20:3000/graphql', undefined)).toBe(
      'http://192.168.1.20:3001',
    );
  });
});
