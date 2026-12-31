import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, ArrowLeftRight, Check, ChevronDown, MessageCircle, Mic, ScanText, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import './landing.css';

const examples = [
  { label: 'At a café', source: 'A coffee and a little time to slow down, please.', translation: 'コーヒーを一杯。少しゆっくりさせてください。', note: 'A natural, friendly way to ask for a coffee and a moment to relax.' },
  { label: 'Finding your way', source: 'Excuse me, which way is the station?', translation: 'すみません、駅はどちらですか？', note: 'すみません politely gets someone’s attention. どちら makes the question more courteous.' },
  { label: 'Something new', source: 'What would you recommend?', translation: 'おすすめは何ですか？', note: 'A useful phrase at a restaurant, café, or local shop. Let someone share their favorite.' },
];

export function LandingPage() {
  const [example, setExample] = useState(0);
  const [mode, setMode] = useState<'translate' | 'explain'>('translate');
  const sample = examples[example];
  useEffect(() => { document.title = 'tabitomo · A little closer, in every language'; }, []);
  return <div className="landing">
    <a className="landing-skip" href="#main">Skip to content</a>
    <div className="landing-wrap">
      <header className="landing-nav">
        <Link className="landing-brand" to="/welcome" aria-label="tabitomo home"><img src="/icons/buddy.png" width="42" height="42" alt="" /><span>tabitomo<span className="landing-wordmark-ja" lang="ja">旅友</span></span></Link>
        <nav aria-label="Main navigation"><a href="#possibilities">Explore</a><a href="#your-way">Your way</a><Link className="landing-nav-cta" to="/app">Open app <ArrowUpRight size={16} /></Link></nav>
      </header>

      <main id="main">
        <section className="landing-hero" aria-labelledby="hero-title">
          <div className="landing-hero-copy">
            <div className="landing-eyebrow"><span /> A little closer, in every language</div>
            <h1 id="hero-title">Less lost.<br />More <span>hello.</span><svg viewBox="0 0 270 24" aria-hidden="true"><path d="M5 15Q110-6 263 9M22 22Q128 3 235 16" /></svg></h1>
            <p>Your words, a new language, and all the little moments in between. Meet tabitomo, your AI translation companion.</p>
            <Link className="landing-primary" to="/app">Start a conversation <ArrowRight size={19} /></Link>
            <span className="landing-cta-note">Opens in your browser · Bring your own AI provider</span>
            <a className="landing-explore" href="#possibilities"><span><ArrowDown size={15} /></span> A good trip starts with a few words</a>
          </div>

          <div className="landing-hero-visual">
            <div className="landing-demo">
              <div className="landing-demo-toolbar">
                <div className="landing-demo-modes" aria-label="Example mode">
                  <button type="button" aria-pressed={mode === 'translate'} onClick={() => setMode('translate')}>Translate</button>
                  <button type="button" aria-pressed={mode === 'explain'} onClick={() => setMode('explain')}>Explain</button>
                </div>
                <span className="landing-demo-label">Example</span>
              </div>
              <div className="landing-demo-languages"><span>English</span><ArrowLeftRight size={16} /><span lang="ja">日本語</span></div>
              <div className="landing-demo-source"><span className="landing-mini-label">Source</span><p>{sample.source}</p></div>
              <div className="landing-demo-result" aria-live="polite"><span className="landing-mini-label">{mode === 'translate' ? 'Translation' : 'Explanation'}</span><p lang={mode === 'translate' ? 'ja' : 'en'}>{mode === 'translate' ? sample.translation : sample.note}</p></div>
              <div className="landing-example-picker" aria-label="Example phrases">{examples.map((item, index) => <button key={item.label} type="button" aria-pressed={example === index} onClick={() => setExample(index)}>{item.label}</button>)}</div>
            </div>
            <img className="landing-buddy" src="/icons/buddy.png" alt="Buddy, tabitomo’s smiling travel companion" width="170" height="170" />
          </div>
        </section>

        <div className="landing-language-line" aria-label="Hello in different languages"><span>Hello.</span><span lang="ja">こんにちは。</span><span lang="zh">你好。</span><span lang="ko">안녕하세요.</span><span lang="fr">Bonjour.</span><span lang="es">Hola.</span></div>

        <section className="landing-possibilities" id="possibilities" aria-labelledby="possibilities-title">
          <div className="landing-section-heading"><span className="landing-eyebrow">SMALL TOOL. OPEN WORLD.</span><h2 id="possibilities-title">For the words.<br />And what’s behind them.</h2><p>A menu worth exploring. A question worth asking.<br />A conversation you’ll remember.</p></div>
          <div className="landing-feature-grid">
            <article className="landing-feature landing-feature-photo"><div className="landing-feature-number">01 <ScanText size={19} /></div><div className="landing-menu-visual" aria-hidden="true"><div className="landing-menu-paper"><span>本日のおすすめ</span><strong>抹茶ラテ</strong><i>Matcha latte</i><span>ほうじ茶 · 焙じ茶</span><strong>季節のケーキ</strong><i>Seasonal cake</i><span>どうぞ、ごゆっくり。</span></div><span className="landing-scan-corner corner-one" /><span className="landing-scan-corner corner-two" /></div><h3>See it. Understand it.</h3><p>Turn signs, menus, and photos into words you can read with image translation and OCR.</p></article>
            <article className="landing-feature landing-feature-voice"><div className="landing-feature-number">02 <Mic size={19} /></div><div className="landing-wave-visual" aria-hidden="true"><div>{[13, 26, 41, 22, 54, 68, 37, 82, 56, 32, 62, 44, 22, 49, 29, 16, 10].map((height, i) => <span key={i} style={{ height }} />)}</div><span>“Is this the way to the old town?”</span></div><h3>Say what’s on your mind.</h3><p>Speak naturally, turn speech into text, and translate it. Listen to the words before you try them.</p></article>
            <article className="landing-feature landing-feature-context"><div className="landing-feature-number">03 <MessageCircle size={19} /></div><div className="landing-context-visual" aria-hidden="true"><span lang="ja">いただきます</span><div><span>More than “let’s eat.”</span><p>A small expression of gratitude before a meal.</p></div></div><h3>Get the little nuances.</h3><p>Explore meanings, grammar, and polite expressions with explanations and quick language questions.</p></article>
          </div>
        </section>

        <section className="landing-your-way" id="your-way" aria-labelledby="your-way-title"><div className="landing-your-way-art" aria-hidden="true"><div><SlidersHorizontal size={27} /><span>Your provider.<br />Your preferences.</span></div><span className="landing-provider-pill"><Check size={15} /> A familiar setup, wherever you go</span></div><div><span className="landing-eyebrow">MAKE YOURSELF AT HOME</span><h2 id="your-way-title">Your companion.<br />On your terms.</h2><p>Connect your own AI provider and choose the models that work for you. Move your settings between devices with a password-encrypted file or QR code.</p><div className="landing-privacy-line"><ShieldCheck size={21} /><span>You choose what leaves your device. tabitomo asks before sending content to an AI service.</span></div><a className="landing-text-link" href="/privacy.html">Read our privacy policy <ArrowUpRight size={16} /></a></div></section>

        <section className="landing-faq" aria-labelledby="faq-title"><div><span className="landing-eyebrow">BEFORE YOU SET OFF</span><h2 id="faq-title">A few things<br />to know.</h2></div><div>
          <details><summary>What do I need to get started?<ChevronDown size={18} /></summary><p>An existing API key from a supported AI provider. Open the app, enter your connection details, and choose a model. No tabitomo account is required. Your provider may charge for usage.</p></details>
          <details><summary>Can I use it offline?<ChevronDown size={18} /></summary><p>Local speech recognition and OCR can process inputs on your device when the required models are available. Translation, explanations, and Q&amp;A still need your configured AI service. The app does not include a fully offline translator.</p></details>
          <details><summary>Where does my content go?<ChevronDown size={18} /></summary><p>After you allow sharing, content goes directly to the service you configure. Your provider’s retention and privacy terms apply. You can reset sharing permissions in Settings. The <a href="/privacy.html">privacy policy</a> explains local storage, iCloud, and deletion.</p></details>
          <details><summary>Can I use tabitomo on my phone?<ChevronDown size={18} /></summary><p>Yes. Open the Web app in your mobile browser or add it to your home screen. The native iOS app is being prepared for the App Store.</p></details>
        </div></section>

        <section className="landing-final-cta"><span lang="ja" aria-hidden="true">旅友</span><div><h2>The world has a lot to say.</h2><p>Let’s find your words.</p></div><Link className="landing-primary" to="/app">Open tabitomo <ArrowRight size={19} /></Link></section>
      </main>
      <footer className="landing-footer"><Link className="landing-brand" to="/welcome"><img src="/icons/buddy.png" width="34" height="34" alt="" /><span>tabitomo</span></Link><span>A little companion for a bigger world.</span><nav aria-label="Footer navigation"><a href="/privacy.html">Privacy</a><a href="/support.html">Support</a><a href="/licenses.html">Licenses</a></nav></footer>
    </div>
  </div>;
}
