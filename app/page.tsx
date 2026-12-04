import DiveExperience from "@/components/DiveExperience";
import SiteFooter from "@/components/SiteFooter";
import { links, site } from "@/lib/content";

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#content">
        Skip the dive — go to guides and links
      </a>
      <header className="site-header">
        <a className="site-header__brand" href="#top">
          <span className="site-header__mark" aria-hidden="true" />
          {site.name}
        </a>
        <nav aria-label="Primary" className="site-header__nav">
          <a href={links.atlas}>Eddy Atlas</a>
          <a href={links.species}>Species</a>
          <a href={links.methods}>Methods</a>
          <a href={links.shop}>Shop</a>
        </nav>
      </header>
      <noscript>
        <p className="noscript-note">The interactive descent needs JavaScript — all guides and links are below.</p>
      </noscript>
      <DiveExperience />
      <SiteFooter />
    </>
  );
}
