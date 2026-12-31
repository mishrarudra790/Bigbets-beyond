/** Where to go after signing in or registering, if something on the page asked to have the visitor back. Read once. */
export function comeBack(): string {
  try {
    const to = sessionStorage.getItem('after-sign-in') ?? '';
    sessionStorage.removeItem('after-sign-in');
    return to === '/#startups' ? to : '';
  } catch {
    return '';
  }
}
