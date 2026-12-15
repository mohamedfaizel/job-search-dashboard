import { webUrlFrom } from './web-url';

describe('webUrlFrom', () => {
  it('uses the .env address when there is one', () => {
    expect(webUrlFrom('http://x:3000/graphql', 'https://jobs.example.com/')).toBe(
      'https://jobs.example.com',
    );
  });

  it('turns api. into app. on a server', () => {
    expect(webUrlFrom('https://api.example.com/graphql', undefined)).toBe(
      'https://app.example.com',
    );
  });

  it('uses the website port on your computer', () => {
    expect(webUrlFrom('http://192.168.1.20:3000/graphql', undefined)).toBe(
      'http://192.168.1.20:3001',
    );
  });
});
