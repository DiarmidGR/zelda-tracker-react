/* The site footer: one quiet line — copyright, GitHub, and when this build
 * was made. Provenance and the Nintendo disclaimer live in the README. */
export default function Footer() {
  const built = new Date(__BUILD_TIME__);
  const date = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(built);

  return (
    <footer className="site-footer">
      <div className="wrap">
        <p>
          &copy; {built.getFullYear()} Diarmid Rendell
          <span className="site-footer__sep">&middot;</span>
          <a href="https://github.com/DiarmidGR" rel="noopener">
            GitHub
          </a>
          <span className="site-footer__sep">&middot;</span>
          Last modified {date}
        </p>
      </div>
    </footer>
  );
}