import { Link } from 'react-router-dom';
import { useSite } from '../../context/SiteContext';
import { ArrowOut, Fancy } from '../ui';
import { Visual } from './Hero';

/** The top of the homepage while no event is shown. */
export default function NormalHero() {
  const { site } = useSite();
  return (
    <section id="home" className="aurora relative overflow-hidden">
      <div className="container-x grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:py-20">
        <div className="text-center lg:text-left">
          <h1 className="h-display"><Fancy text={site.normalPage.title} dot={false} /></h1>
          {site.normalPage.text && <p className="mx-auto mt-6 max-w-xl whitespace-pre-line text-lg leading-relaxed text-soft sm:text-xl lg:mx-0">{site.normalPage.text}</p>}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <Link to="/#about" className="btn-white">About us<ArrowOut /></Link>
            <Link to="/#contact" className="btn-ghost">Contact us</Link>
          </div>
        </div>
        {site.mode !== 'event' && <Visual animated={false} />}
      </div>
    </section>
  );
}
