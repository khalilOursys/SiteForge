import { useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  Globe,
  HelpCircle,
  KeyRound,
  LayoutTemplate,
  Mail,
  Monitor,
  Palette,
  PenLine,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react';
import type { PackType } from '../types/builder';
import { MotionBlock } from './MotionBlock';
import { SpotlightCard } from './SpotlightCard';

interface LandingHomePageProps {
  onStartBuilder: (pack?: PackType) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

const HERO_WORDS = [
  'Créez',
  'le',
  'site',
  'de',
  'votre',
  'entreprise',
  'en',
  'quelques',
  'minutes',
];

const PREVIEW_PALETTES = [
  { id: 'ocean', label: 'Océan', primary: '#0284c7', secondary: '#0f172a', accent: '#38bdf8' },
  {
    id: 'emeraude',
    label: 'Émeraude',
    primary: '#059669',
    secondary: '#0f172a',
    accent: '#34d399',
  },
  { id: 'ambre', label: 'Ambre', primary: '#d97706', secondary: '#1c1917', accent: '#f59e0b' },
] as const;

const PREVIEW_TABS = [
  {
    id: 'accueil',
    label: 'Accueil',
    headline: 'Pains au levain et pâtisseries artisanales à Bordeaux',
    body: 'Textes, couleurs et pages prêts à ajuster directement depuis votre navigateur avant la mise en ligne.',
    cta: 'Découvrir la maison',
  },
  {
    id: 'services',
    label: 'Services',
    headline: 'Commandes sur mesure et livraisons professionnelles',
    body: 'Présentez clairement vos prestations, vos horaires et vos points forts sur une page dédiée.',
    cta: 'Voir les prestations',
  },
  {
    id: 'contact',
    label: 'Contact',
    headline: 'Un formulaire clair pour recevoir vos demandes',
    body: 'Vos coordonnées, votre adresse et un formulaire simple pour permettre à vos clients de vous joindre.',
    cta: 'Nous écrire',
  },
] as const;

const STEPS_DATA = [
  {
    num: '01',
    icon: PenLine,
    title: 'Décrivez votre activité',
    text: 'Indiquez votre nom, votre métier et vos services.',
    previewTitle: 'Identité de l’entreprise',
    previewRows: [
      { label: 'Nom', value: 'Boulangerie Martin' },
      { label: 'Métier', value: 'Boulangerie artisanale · Bordeaux' },
      { label: 'Services', value: 'Pains au levain, viennoiseries, commandes' },
    ],
  },
  {
    num: '02',
    icon: SlidersHorizontal,
    title: 'Prévisualisez',
    text: 'Voyez votre site, puis modifiez les textes et les couleurs.',
    previewTitle: 'Édition directe dans le navigateur',
    previewRows: [
      { label: 'Pages', value: 'Accueil · À propos · Services · Contact' },
      { label: 'Textes', value: 'Modifiables en temps réel avant publication' },
      { label: 'Couleurs', value: 'Palette harmonisée avec votre logo' },
    ],
  },
  {
    num: '03',
    icon: Globe,
    title: 'Publiez',
    text: 'Choisissez votre nom de domaine et mettez votre site en ligne.',
    previewTitle: 'Mise en ligne simplifiée',
    previewRows: [
      { label: 'Domaine', value: 'boulangerie-martin.fr' },
      { label: 'Sous-domaine', value: 'Inclus en version initiale' },
      { label: 'Mises à jour', value: 'Modifiable à tout moment après publication' },
    ],
  },
] as const;

const WHY_ITEMS = [
  {
    num: '01',
    icon: KeyRound,
    span: 'lg:col-span-6',
    tone: 'sky' as const,
    text: 'Vous gardez la maîtrise : vos textes, vos couleurs et vos données vous appartiennent.',
  },
  {
    num: '02',
    icon: Download,
    span: 'lg:col-span-3',
    tone: 'amber' as const,
    text: 'Vous pouvez exporter votre site.',
  },
  {
    num: '03',
    icon: ShieldCheck,
    span: 'lg:col-span-3',
    tone: 'sky' as const,
    text: 'Vos données sont protégées, et vos mots de passe sont chiffrés.',
  },
] as const;

const FAQ_ITEMS = [
  {
    q: 'Ai-je besoin de connaissances techniques ?',
    a: 'Non. Tout se fait depuis le navigateur.',
  },
  {
    q: 'Puis-je utiliser mon propre nom de domaine ?',
    a: 'Oui, en version complète. La version initiale publie sur un sous-domaine.',
  },
  {
    q: 'Puis-je modifier mon site après sa publication ?',
    a: 'Oui, à tout moment.',
  },
  {
    q: 'Que se passe-t-il si je veux quitter le service ?',
    a: 'Vous pouvez exporter votre site et vos données.',
  },
] as const;

const STUDIO_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function LandingHomePage({ onStartBuilder, onToast }: LandingHomePageProps) {
  const heroStageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroStageRef,
    offset: ['start end', 'center center'],
  });
  const stageRotateX = useTransform(heroScroll, [0, 1], [6, 0]);
  const stageScale = useTransform(heroScroll, [0, 1], [0.975, 1]);

  const [paletteIdx, setPaletteIdx] = useState(0);
  const [previewTab, setPreviewTab] = useState<(typeof PREVIEW_TABS)[number]['id']>('accueil');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const activePalette = PREVIEW_PALETTES[paletteIdx];
  const activePreviewContent = PREVIEW_TABS.find((t) => t.id === previewTab) ?? PREVIEW_TABS[0];
  const activeStep = STEPS_DATA[activeStepIdx] ?? STEPS_DATA[0];

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    const name = contactName.trim();
    const email = contactEmail.trim();
    const message = contactMessage.trim();

    if (name.length < 2) {
      setContactError('Veuillez indiquer votre nom.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setContactError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (message.length < 10) {
      setContactError('Veuillez écrire un message d’au moins 10 caractères.');
      return;
    }

    setContactError('');
    setContactSent(true);
    setContactName('');
    setContactEmail('');
    setContactMessage('');
    onToast('Votre message a bien été envoyé.', 'success');
  };

  return (
    <div className="space-y-24 pb-20 sm:space-y-32">
      {/* Bloc 1 : Accueil (Hero) */}
      <section aria-labelledby="home-hero-title" className="pt-6 sm:pt-12">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-12">
          <div className="space-y-7 lg:col-span-6">
            <MotionBlock variant="clip-up">
              <p className="font-mono text-xs font-medium tracking-wide text-sky-400">
                Atelier Web · Sans code · Entreprises françaises
              </p>
            </MotionBlock>

            {/* Kinetic Word-by-Word Masked Headline Reveal */}
            <h1
              id="home-hero-title"
              className="text-4xl font-bold leading-[1.05] tracking-tight text-slate-50 sm:text-5xl lg:text-[3.65rem]"
            >
              {HERO_WORDS.map((word, idx) => (
                <span
                  key={`${word}-${idx}`}
                  className="mr-[0.26em] inline-block overflow-hidden align-bottom"
                >
                  <motion.span
                    className={`inline-block ${
                      idx >= 6
                        ? 'bg-gradient-to-r from-sky-300 via-sky-200 to-amber-200 bg-clip-text text-transparent'
                        : ''
                    }`}
                    initial={{ y: '105%', opacity: 0 }}
                    animate={{ y: '0%', opacity: 1 }}
                    transition={{
                      duration: 0.56,
                      delay: 0.04 + idx * 0.036,
                      ease: STUDIO_EASE,
                    }}
                  >
                    {word}
                  </motion.span>
                </span>
              ))}
            </h1>

            <MotionBlock variant="item" delay={0.28}>
              <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Téléversez votre logo, décrivez votre activité, et obtenez un site professionnel que
                vous pouvez modifier et publier vous-même.
              </p>
            </MotionBlock>

            <MotionBlock
              variant="item"
              delay={0.34}
              className="flex flex-wrap items-center gap-4 pt-1"
            >
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.975 }}
                transition={{ duration: 0.18, ease: STUDIO_EASE }}
                onClick={() => onStartBuilder()}
                className="group inline-flex min-h-[52px] items-center gap-2.5 rounded-xl bg-slate-50 px-6 py-3 text-sm font-semibold text-slate-950 shadow-[0_14px_34px_-10px_rgba(56,189,248,0.45)] transition-colors hover:bg-white cursor-pointer whitespace-nowrap"
              >
                <span>Créer mon site</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </motion.button>

              <a
                href="#comment-ca-marche"
                className="inline-flex min-h-[52px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-slate-100 backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-400/50 hover:bg-white/[0.08] whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Comment ça marche</span>
              </a>
            </MotionBlock>
          </div>

          {/* Scroll-Driven Interactive Liquid Glass Product Sandbox */}
          <div ref={heroStageRef} className="perspective-stage lg:col-span-6">
            <motion.div
              style={{
                rotateX: stageRotateX,
                scale: stageScale,
                transformOrigin: 'center bottom',
              }}
              initial={{ opacity: 0, y: 26 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.16, ease: STUDIO_EASE }}
            >
              <SpotlightCard className="glass-top-beam rounded-2xl">
                {/* Browser Chrome with Device Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-3">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                    <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                    <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                  </div>

                  <div className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#080a0f]/80 px-3 py-0.5 font-mono text-[11px] text-slate-300">
                    <Globe className="h-3 w-3 text-sky-400" aria-hidden="true" />
                    <span>mon-entreprise.fr</span>
                  </div>

                  <div
                    className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#080a0f]/80 p-0.5"
                    role="group"
                    aria-label="Format d’aperçu"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('desktop')}
                      aria-pressed={previewDevice === 'desktop'}
                      aria-label="Aperçu bureau"
                      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                        previewDevice === 'desktop'
                          ? 'bg-white/15 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('mobile')}
                      aria-pressed={previewDevice === 'mobile'}
                      aria-label="Aperçu mobile"
                      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
                        previewDevice === 'mobile'
                          ? 'bg-white/15 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Live Resizable Mini-Site Canvas */}
                <div className="studio-dot-stage flex justify-center p-4 sm:p-6">
                  <motion.div
                    layout
                    transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                    className={`w-full overflow-hidden rounded-xl border border-slate-900/15 bg-white text-slate-900 shadow-[0_24px_48px_-18px_rgba(0,0,0,0.65)] ${
                      previewDevice === 'mobile' ? 'max-w-[300px]' : 'max-w-full'
                    }`}
                  >
                    {/* Mini-Site Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
                      <div className="flex items-center gap-2.5">
                        <motion.span
                          animate={{ backgroundColor: activePalette.primary }}
                          transition={{ duration: 0.3 }}
                          className="flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-semibold text-white"
                        >
                          BM
                        </motion.span>
                        <span className="text-sm font-bold text-slate-950">Boulangerie Martin</span>
                      </div>

                      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                        {PREVIEW_TABS.map((tab) => {
                          const active = tab.id === previewTab;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setPreviewTab(tab.id)}
                              className={`relative rounded-md px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                active ? 'text-slate-950' : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="hero-preview-tab-bg"
                                  transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                                  className="absolute inset-0 rounded-md bg-white shadow-2xs"
                                />
                              )}
                              <span className="relative z-10">{tab.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Mini-Site Animated Content */}
                    <div className="min-h-[192px] p-5 sm:p-6">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={activePreviewContent.id}
                          initial={{ opacity: 0, y: 10, filter: 'blur(3px)' }}
                          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                          exit={{ opacity: 0, y: -8, filter: 'blur(3px)' }}
                          transition={{ duration: 0.24, ease: STUDIO_EASE }}
                          className="space-y-3"
                        >
                          <div
                            className="h-1 w-9 rounded-full transition-colors duration-300"
                            style={{ backgroundColor: activePalette.accent }}
                            aria-hidden="true"
                          />
                          <p
                            className="text-lg font-bold leading-snug sm:text-xl transition-colors duration-300"
                            style={{
                              fontFamily: 'var(--font-display)',
                              color: activePalette.secondary,
                            }}
                          >
                            {activePreviewContent.headline}
                          </p>
                          <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                            {activePreviewContent.body}
                          </p>
                          <div className="pt-1">
                            <span
                              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-colors duration-300"
                              style={{ backgroundColor: activePalette.primary }}
                            >
                              <span>{activePreviewContent.cta}</span>
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </span>
                          </div>
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    {/* Interactive Live Palette Selector */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/90 px-4 py-3 sm:px-5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Palette className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-slate-600">Palette :</span>
                        <div className="flex items-center gap-1.5">
                          {PREVIEW_PALETTES.map((pal, idx) => {
                            const selected = idx === paletteIdx;
                            return (
                              <button
                                key={pal.id}
                                type="button"
                                aria-label={`Palette ${pal.label}`}
                                aria-pressed={selected}
                                onClick={() => setPaletteIdx(idx)}
                                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                                  selected
                                    ? 'border-slate-950 bg-white text-slate-950 shadow-2xs'
                                    : 'border-slate-200 bg-white/75 text-slate-600 hover:border-slate-300 hover:bg-white'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-xs"
                                  style={{ backgroundColor: pal.primary }}
                                  aria-hidden="true"
                                />
                                <span>{pal.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                </div>
              </SpotlightCard>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Bloc 2 : Présentation */}
      <section aria-labelledby="home-presentation-title">
        <SpotlightCard className="glass-top-beam rounded-3xl p-8 sm:p-12">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
            <MotionBlock variant="slide-left" className="space-y-4 lg:col-span-5">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/10 text-sky-300">
                <LayoutTemplate className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="font-mono text-xs font-medium text-sky-400">Présentation</p>
              <h2
                id="home-presentation-title"
                className="text-2xl font-bold leading-tight text-slate-50 sm:text-3xl"
              >
                Un site web sans code, pensé pour les entreprises françaises
              </h2>
            </MotionBlock>

            <MotionBlock variant="slide-right" delay={0.08} className="space-y-6 lg:col-span-7">
              <motion.div
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.75, ease: STUDIO_EASE }}
                className="h-px w-full origin-left bg-gradient-to-r from-sky-400/60 via-amber-400/35 to-transparent"
                aria-hidden="true"
              />
              <p className="max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Notre outil transforme votre logo et votre description en un site web clair et
                professionnel. Vous voyez le résultat avant de publier, vous modifiez les textes et
                les couleurs, puis vous choisissez votre nom de domaine.
              </p>

              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-3">
                {[
                  { icon: Palette, label: 'Logo et couleurs' },
                  { icon: Eye, label: 'Aperçu avant publication' },
                  { icon: Globe, label: 'Nom de domaine' },
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <MotionBlock
                      key={item.label}
                      variant="item"
                      delay={0.14 + idx * 0.07}
                      className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-sm font-medium text-slate-100"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-400/12 text-sky-300">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>{item.label}</span>
                    </MotionBlock>
                  );
                })}
              </div>
            </MotionBlock>
          </div>
        </SpotlightCard>
      </section>

      {/* Bloc 3 : Comment ça marche (Interactive 3-Step Bento Showcase) */}
      <section id="comment-ca-marche" aria-labelledby="home-how-title" className="space-y-10">
        <MotionBlock variant="clip-up" className="space-y-2.5">
          <p className="font-mono text-xs font-medium text-sky-400">Comment ça marche</p>
          <h2 id="home-how-title" className="text-2xl font-bold text-slate-50 sm:text-3xl">
            Trois étapes simples, du projet à la mise en ligne
          </h2>
        </MotionBlock>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <ol className="space-y-4 lg:col-span-7">
            {STEPS_DATA.map((step, idx) => {
              const Icon = step.icon;
              const isSelected = activeStepIdx === idx;
              return (
                <li key={step.num}>
                  <MotionBlock variant="card" delay={idx * 0.08}>
                    <button
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      onMouseEnter={() => setActiveStepIdx(idx)}
                      aria-pressed={isSelected}
                      className={`group relative flex w-full items-start gap-5 rounded-2xl border p-5 text-left transition-all duration-200 cursor-pointer sm:p-6 ${
                        isSelected
                          ? 'border-sky-400/45 bg-white/[0.06] shadow-[0_16px_40px_-20px_rgba(56,189,248,0.35)]'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="how-active-step-rail"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="pointer-events-none absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-gradient-to-b from-sky-400 to-amber-400"
                          aria-hidden="true"
                        />
                      )}

                      <motion.span
                        whileHover={{ rotate: -6, scale: 1.08 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                          isSelected
                            ? 'border-sky-400/40 bg-sky-400/15 text-sky-300'
                            : 'border-white/10 bg-white/[0.04] text-slate-300 group-hover:text-sky-300'
                        }`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </motion.span>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-lg font-bold text-slate-50">{step.title}</h3>
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              isSelected ? 'text-sky-300' : 'text-slate-500'
                            }`}
                          >
                            {step.num}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-300">{step.text}</p>
                      </div>
                    </button>
                  </MotionBlock>
                </li>
              );
            })}
          </ol>

          {/* Animated Step Stage Pane */}
          <div className="perspective-stage lg:col-span-5">
            <MotionBlock variant="tilt-up" delay={0.14} className="h-full">
              <SpotlightCard
                tone={activeStepIdx === 2 ? 'amber' : 'sky'}
                className="glass-top-beam flex h-full flex-col justify-between rounded-3xl p-6 sm:p-8"
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeStep.num}
                    initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -10, filter: 'blur(4px)' }}
                    transition={{ duration: 0.26, ease: STUDIO_EASE }}
                    className="space-y-6"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <span className="font-mono text-xs font-medium text-sky-300">
                        Étape {activeStep.num} / 03
                      </span>
                      <span className="font-mono text-xs text-slate-400">{activeStep.title}</span>
                    </div>

                    <div className="space-y-2">
                      <p
                        className="text-xl font-bold text-slate-50"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {activeStep.previewTitle}
                      </p>
                      <p className="text-sm text-slate-300">{activeStep.text}</p>
                    </div>

                    <div className="space-y-3">
                      {activeStep.previewRows.map((row, rowIdx) => (
                        <motion.div
                          key={row.label}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.24, delay: rowIdx * 0.06, ease: STUDIO_EASE }}
                          className="rounded-xl border border-white/10 bg-[#080a0f]/75 px-4 py-3"
                        >
                          <p className="font-mono text-[11px] text-slate-400">{row.label}</p>
                          <p className="mt-0.5 text-sm font-medium text-slate-100">{row.value}</p>
                        </motion.div>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>

                <div className="pt-6">
                  <motion.button
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onStartBuilder()}
                    className="group inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-sky-400/50 hover:bg-white/[0.1] cursor-pointer"
                  >
                    <span>Démarrer maintenant</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </motion.button>
                </div>
              </SpotlightCard>
            </MotionBlock>
          </div>
        </div>
      </section>

      {/* Bloc 4 : Nos offres (Asymmetric 12-Column Spotlight Bento) */}
      <section aria-labelledby="home-offers-title" className="space-y-10">
        <MotionBlock variant="clip-up" className="space-y-2.5">
          <p className="font-mono text-xs font-medium text-sky-400">Nos offres</p>
          <h2 id="home-offers-title" className="text-2xl font-bold text-slate-50 sm:text-3xl">
            Deux formules adaptées à votre activité
          </h2>
        </MotionBlock>

        <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
          <MotionBlock variant="slide-left" interactive delay={0.05} className="lg:col-span-5">
            <SpotlightCard className="group flex h-full flex-col justify-between gap-8 rounded-3xl p-8">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-slate-100 transition-transform duration-200 group-hover:-rotate-3 group-hover:scale-105">
                    <LayoutTemplate className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="font-mono text-xs font-medium text-slate-400">Pack 01</p>
                </div>
                <h3 className="text-2xl font-bold text-slate-50">Pack Vitrine</h3>
                <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                  Pages d'accueil, à propos, services et contact ; logo et couleurs ; aperçu et
                  modification des textes ; vérification du nom de domaine et publication.
                </p>
              </div>
              <div>
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onStartBuilder('vitrine')}
                  className="group/btn inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-2.5 text-sm font-semibold text-slate-50 transition-colors hover:border-sky-400/50 hover:bg-white/[0.12] cursor-pointer whitespace-nowrap"
                >
                  <span>Créer mon site</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-1"
                    aria-hidden="true"
                  />
                </motion.button>
              </div>
            </SpotlightCard>
          </MotionBlock>

          <MotionBlock variant="slide-right" interactive delay={0.12} className="lg:col-span-7">
            <SpotlightCard
              tone="amber"
              className="group glass-top-beam flex h-full flex-col justify-between gap-8 rounded-3xl border-sky-400/25 p-8"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/35 bg-gradient-to-br from-sky-400/25 to-amber-400/20 text-amber-200 transition-transform duration-200 group-hover:rotate-3 group-hover:scale-105">
                    <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="font-mono text-xs font-medium text-amber-300">Pack 02</p>
                </div>
                <h3 className="text-2xl font-bold text-slate-50">Pack E-commerce</h3>
                <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  Tout le pack Vitrine, plus un catalogue de produits par catégorie, un panier et un
                  formulaire de commande. Le paiement en ligne arrive bientôt.
                </p>
              </div>
              <div>
                <motion.button
                  type="button"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onStartBuilder('ecommerce')}
                  className="group/btn inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-slate-50 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_12px_28px_-10px_rgba(56,189,248,0.4)] transition-colors hover:bg-white cursor-pointer whitespace-nowrap"
                >
                  <span>Créer mon site</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-1"
                    aria-hidden="true"
                  />
                </motion.button>
              </div>
            </SpotlightCard>
          </MotionBlock>
        </div>
      </section>

      {/* Bloc 5 : Pourquoi nous choisir (Asymmetric Bento Grid) */}
      <section aria-labelledby="home-why-title" className="space-y-10">
        <MotionBlock variant="clip-up" className="space-y-2.5">
          <p className="font-mono text-xs font-medium text-sky-400">Pourquoi nous choisir</p>
          <h2 id="home-why-title" className="text-2xl font-bold text-slate-50 sm:text-3xl">
            Conçu pour rester simple, ouvert et maîtrisé
          </h2>
        </MotionBlock>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {WHY_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <MotionBlock
                key={item.num}
                variant="card"
                interactive
                delay={idx * 0.1}
                className={item.span}
              >
                <SpotlightCard
                  tone={item.tone}
                  className="group relative flex h-full flex-col justify-between gap-6 rounded-2xl p-7"
                >
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-gradient-to-r from-sky-400 to-amber-400 transition-transform duration-300 group-hover:scale-x-100"
                    aria-hidden="true"
                  />
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105 ${
                        item.tone === 'amber'
                          ? 'border-amber-400/25 bg-amber-400/12 text-amber-300'
                          : 'border-sky-400/25 bg-sky-400/12 text-sky-300'
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      {item.num}
                    </span>
                  </div>
                  <p className="text-base font-medium leading-relaxed text-slate-100 sm:text-lg">
                    {item.text}
                  </p>
                </SpotlightCard>
              </MotionBlock>
            );
          })}
        </div>
      </section>

      {/* Bloc 6 : Questions fréquentes */}
      <section
        aria-labelledby="home-faq-title"
        className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14"
      >
        <MotionBlock variant="slide-left" className="space-y-3 lg:col-span-4">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/25 bg-sky-400/10 text-sky-300">
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="font-mono text-xs font-medium text-sky-400">Questions fréquentes</p>
          <h2 id="home-faq-title" className="text-2xl font-bold text-slate-50 sm:text-3xl">
            Les réponses essentielles avant de commencer
          </h2>
        </MotionBlock>

        <div className="space-y-3.5 lg:col-span-8">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            const panelId = `home-faq-panel-${idx}`;
            return (
              <MotionBlock key={item.q} variant="item" delay={idx * 0.08}>
                <SpotlightCard
                  className={`rounded-2xl transition-colors ${isOpen ? 'border-sky-400/35' : ''}`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex min-h-[60px] w-full items-center justify-between gap-4 px-6 py-4 text-left text-base font-semibold text-slate-50 transition-colors hover:bg-white/[0.03] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <motion.span
                      animate={{ rotate: isOpen ? 45 : 0 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                        isOpen
                          ? 'border-sky-400/40 bg-sky-400/15 text-sky-300'
                          : 'border-white/10 bg-white/[0.04] text-slate-300'
                      }`}
                      aria-hidden="true"
                    >
                      <Plus className="h-4 w-4" />
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={panelId}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.24, ease: STUDIO_EASE }}
                        className="overflow-hidden"
                      >
                        <div className="border-t border-white/10 px-6 py-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                          {item.a}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </SpotlightCard>
              </MotionBlock>
            );
          })}
        </div>
      </section>

      {/* Bloc 7 : Contact */}
      <section aria-labelledby="home-contact-title" className="perspective-stage">
        <MotionBlock variant="tilt-up">
          <SpotlightCard className="glass-top-beam grid grid-cols-1 gap-10 rounded-3xl p-8 sm:p-12 lg:grid-cols-12 lg:gap-14">
            <MotionBlock variant="slide-left" delay={0.08} className="space-y-4 lg:col-span-5">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-amber-300">
                <Mail className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="font-mono text-xs font-medium text-sky-400">Contact</p>
              <h2 id="home-contact-title" className="text-2xl font-bold text-slate-50 sm:text-3xl">
                Une question ? Écrivez-nous
              </h2>
              <p className="max-w-sm text-sm leading-relaxed text-slate-300 sm:text-base">
                Indiquez votre nom, votre e-mail et votre message. Nous vous répondrons rapidement.
              </p>
            </MotionBlock>

            <MotionBlock variant="slide-right" delay={0.12} className="lg:col-span-7">
              <form onSubmit={handleContactSubmit} className="space-y-5" noValidate>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="home-contact-name"
                      className="block text-sm font-semibold text-slate-100"
                    >
                      Nom
                    </label>
                    <input
                      id="home-contact-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={contactName}
                      onChange={(e) => {
                        setContactName(e.target.value);
                        setContactSent(false);
                      }}
                      placeholder="Votre nom"
                      className="obsidian-input min-h-[46px] w-full rounded-xl px-4 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="home-contact-email"
                      className="block text-sm font-semibold text-slate-100"
                    >
                      E-mail
                    </label>
                    <input
                      id="home-contact-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={contactEmail}
                      onChange={(e) => {
                        setContactEmail(e.target.value);
                        setContactSent(false);
                      }}
                      placeholder="vous@entreprise.fr"
                      className="obsidian-input min-h-[46px] w-full rounded-xl px-4 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="home-contact-msg"
                    className="block text-sm font-semibold text-slate-100"
                  >
                    Message
                  </label>
                  <textarea
                    id="home-contact-msg"
                    rows={4}
                    required
                    value={contactMessage}
                    onChange={(e) => {
                      setContactMessage(e.target.value);
                      setContactSent(false);
                    }}
                    placeholder="Votre question…"
                    className="obsidian-input w-full rounded-xl p-4 text-sm"
                  />
                </div>

                <AnimatePresence>
                  {contactError && (
                    <motion.p
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      role="alert"
                      className="text-sm font-medium text-rose-300"
                    >
                      {contactError}
                    </motion.p>
                  )}

                  {contactSent && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.98, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      role="status"
                      className="flex items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm font-medium text-emerald-200"
                    >
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-300"
                        aria-hidden="true"
                      />
                      <span>Merci, votre message a bien été envoyé.</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <motion.button
                  type="submit"
                  whileHover={{ y: -1, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.16, ease: STUDIO_EASE }}
                  className="group inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-slate-50 px-6 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_12px_28px_-10px_rgba(56,189,248,0.4)] transition-colors hover:bg-white cursor-pointer whitespace-nowrap"
                >
                  <span>Envoyer</span>
                  <Send
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </motion.button>
              </form>
            </MotionBlock>
          </SpotlightCard>
        </MotionBlock>
      </section>
    </div>
  );
}
