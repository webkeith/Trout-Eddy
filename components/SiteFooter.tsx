import NewsletterForm from "@/components/NewsletterForm";
import { destinations, links, methods, site, species } from "@/lib/content";

/** Server-rendered destinations and footer — everything essential, outside the 3D experience. */
export default function SiteFooter() {
  return (
    <main id="content" className="content">
      <section id="plan" className="section" aria-labelledby="plan-title">
        <p className="section__eyebrow">Plan your day</p>
        <h2 id="plan-title" className="section__title">
          Your next day on the water starts here.
        </h2>
        <ul className="destinations">
          {destinations.map((d) => (
            <li key={d.label}>
              <a href={d.href} className="destination">
                <span className="destination__label">{d.label}</span>
                <span className="destination__desc">{d.description}</span>
                <span className="destination__arrow" aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="section" aria-label="Newsletter">
        <NewsletterForm />
      </section>

      <footer className="footer">
        <div className="footer__brand">
          <span className="site-header__mark" aria-hidden="true" />
          <span>{site.name}</span>
          <p>{site.tagline}</p>
        </div>
        <nav className="footer__cols" aria-label="Footer">
          <div>
            <h3>Waters</h3>
            <a href={links.atlas}>Eddy Atlas</a>
            <a href={links.guides}>Lake &amp; water guides</a>
          </div>
          <div>
            <h3>Trout</h3>
            {species.map((s) => (
              <a key={s.id} href={s.href}>
                {s.name}
              </a>
            ))}
            <a href={links.hatches}>Hatch Library</a>
          </div>
          <div>
            <h3>Fishing</h3>
            {methods.map((m) => (
              <a key={m.label} href={m.href}>
                {m.label}
              </a>
            ))}
            <a href={links.setup}>Find your setup</a>
          </div>
          <div>
            <h3>More</h3>
            <a href={links.resources}>Fishing resources</a>
            <a href={links.shop}>Shop</a>
            <a href="#top">Back to the surface ↑</a>
          </div>
        </nav>
        <p className="footer__legal">
          © {new Date().getFullYear()} {site.name}. Check local regulations and access rules before you fish.
        </p>
      </footer>
    </main>
  );
}
