import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Compass, Languages, MessagesSquare, Route } from 'lucide-react';
import { SAMPLES, sampleTrip } from '../../packages/tabitomo-core/src/travel/samples';
import { durationLabel } from '../../packages/tabitomo-core/src/travel/itinerary';
import './landing.css';

const phrases = [
  { lang: 'ja', phrase: 'おすすめは何ですか？', meaning: 'What do you recommend?', place: 'Nishiki Market' },
  { lang: 'fr', phrase: 'Où se trouve l’entrée ?', meaning: 'Where is the entrance?', place: 'Musée du Louvre' },
  { lang: 'en', phrase: 'Is this the way to the gardens?', meaning: 'Asking for directions', place: 'Gardens by the Bay' },
];
const tools = [
  { title: 'Plan a trip', to: '/app', Icon: Route, body: 'Add stops, set times and compare ways to get there.' },
  { title: 'Guide', to: '/app/guide', Icon: Compass, body: 'Find places or ask a question about your next stop.' },
  { title: 'Phrases', to: '/app/phrases', Icon: MessagesSquare, body: 'Practice a conversation and save it for offline use.' },
  { title: 'Translate', to: '/app/translate', Icon: Languages, body: 'Translate a message, a voice recording or a photo.' },
];

function DayPreview() {
  const navigate = useNavigate();
  const [city, setCity] = useState(0);
  const [talk, showTalk] = useState(false);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const sample = SAMPLES[city];
  const card = phrases[city];
  // Merely switching the preview must never create a trip or request a map.
  const add = async () => {
    if (adding) return;
    setFailed(false);
    setAdding(true);
    try {
      const { webTravel } = await import('../travel/platform');
      const { syncTrips } = await import('../travel/browserJournal');
      await syncTrips(webTravel);
      if (!active.current) return;
      webTravel.addTrip(sampleTrip(sample));
      navigate('/app');
    } catch {
      if (active.current) { setAdding(false); setFailed(true); }
    }
  };
  return <section className="landing-preview" aria-label="Day trip preview">
    <img key={sample.city} src={'/travel/' + sample.city.toLowerCase() + '.jpg'}
      alt={sample.theme + ' in ' + sample.city} fetchPriority="high" />
    <div className="landing-copy">
      <div className="landing-switch" role="group" aria-label="Sample destination">
        {SAMPLES.map((item, i) => <button key={item.city} aria-pressed={city === i} disabled={adding}
          onClick={() => setCity(i)}>{item.city}</button>)}
      </div>
      <div className="landing-demo" aria-live="polite">
        <h1>A day in {sample.city}</h1>
        <p>{sample.theme}</p>
        {talk ? <div className="landing-phrase">
          <span>{card.place}</span><strong lang={card.lang}>{card.phrase}</strong><span>{card.meaning}</span>
        </div> : <ol>{sample.places.map(([name,,,, minutes]) => <li key={name}>
          <strong>{name}</strong><span>{durationLabel(minutes)}</span>
        </li>)}</ol>}
      </div>
      <div className="landing-actions">
        <button className="landing-primary" disabled={adding} onClick={() => void add()}>{adding ? 'Adding…' : 'Add to trips'}</button>
        <button onClick={() => showTalk(!talk)}>{talk ? 'Itinerary' : 'Phrases'}</button>
      </div>
      {failed && <p role="alert">Unable to open the trip. Check your connection and try again.</p>}
    </div>
  </section>;
}

export function LandingPage() {
  useEffect(() => { document.title = 'tabitomo · Your travel companion'; }, []);
  return <div className="landing">
    <a className="landing-skip" href="#main">Skip to content</a>
    <div className="landing-wrap">
      <header className="landing-nav">
        <Link className="landing-brand" to="/welcome" aria-label="tabitomo home">
          <img src="/icons/buddy.png" width="40" height="40" alt="" />tabitomo
        </Link>
        <nav aria-label="Main navigation">
          <a href="#tools">Travel tools</a><a href="#faq">FAQ</a>
          <Link className="landing-open" to="/app">Open app <ChevronRight size={16} /></Link>
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <DayPreview />
        <section id="tools">
          <h2>Travel tools</h2>
          <div className="landing-list">{tools.map(({ Icon, title, body, to }) =>
            <Link to={to} key={to}>
              <Icon size={23} /><div><h3>{title}</h3><p>{body}</p></div><ChevronRight size={17} />
            </Link>)}</div>
        </section>
        <section id="faq">
          <h2>Questions</h2>
          <div>
            <details><summary>What do I need to get started?<ChevronDown size={18} /></summary>
              <p>You can build a trip manually, try a sample day and practice starter conversations right away. For AI features, use a supported device model, a local server or your own provider. Online providers may charge for usage.</p></details>
            <details><summary>Can I use it offline?<ChevronDown size={18} /></summary>
              <p>Keep trips and saved conversations on this device. Once the app is available offline, those work without a connection. Maps, live search and remote models need a network. Device AI depends on model availability and language support.</p></details>
            <details><summary>How do travel times work?<ChevronDown size={18} /></summary>
              <p>Enter a duration yourself or check directions in Apple Maps. The iOS app can also compare current MapKit estimates for pinned stops where available. Verify the exact departure, transfers and opening times before leaving.</p></details>
            <details><summary>Where does my content go?<ChevronDown size={18} /></summary>
              <p>Using an online service sends the information it needs to that service. Choose a place by name or request your current location when you want it. <a href="/privacy.html">Read the privacy policy</a></p></details>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <Link className="landing-brand" to="/welcome"><img src="/icons/buddy.png" width="36" height="36" alt="" />tabitomo</Link>
        <nav aria-label="Footer navigation"><a href="/privacy.html">Privacy</a><a href="/support.html">Support</a><a href="/licenses.html">Licenses</a></nav>
      </footer>
    </div>
  </div>;
}
