/* The site footer: provenance and credits. Static markup, identical to the
 * original index.html. */
export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <p>
          Fan-made tracker &middot; not affiliated with Nintendo. The Legend of Zelda &copy;
          Nintendo.
        </p>
        <p>
          Collectible data from the{' '}
          <a href="https://www.zeldadungeon.net/wiki/" rel="noopener">
            Zelda Dungeon Wiki
          </a>
          ; game icons from{' '}
          <a href="https://www.zeldadungeon.net/" rel="noopener">
            Zelda Dungeon
          </a>
          .
        </p>
        <p>
          &copy; Diarmid Rendell &middot;{' '}
          <a href="https://github.com/DiarmidGR" rel="noopener">
            GitHub
          </a>
        </p>
      </div>
    </footer>
  );
}