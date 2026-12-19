import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code,
  Compass,
  HelpCircle,
  Lightbulb,
  MessageCircle,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

/**
 * Configuration and study content for on-campus placement round guides
 * that share a uniform layout (Group Discussion, Technical, Managerial, and HR).
 */
const ROUND_GUIDES = {
  'group-discussion': {
    title: 'Group Discussion (GD)',
    subtitle: 'Structure your thoughts quickly, communicate clearly, and collaborate effectively under time pressure.',
    badge: 'Communication & Reasoning',
    badgeClass: 'tag-amber',
    accentText: 'text-amber-300',
    iconBg: 'bg-amber-400/10 text-amber-300',
    icon: Users,
    duration: '15 – 20 mins',
    panelSize: '8 – 12 candidates',
    overview:
      'Companies use Group Discussions to evaluate communication clarity, logical structuring, listening skills, leadership without dominance, and composure when opinions clash.',
    evaluationCriteria: [
      { label: 'Content & Depth', detail: 'Relevant facts, examples, and structured reasoning (PREP / PESTEL framework).' },
      { label: 'Communication', detail: 'Clear pronunciation, concise sentences, steady pace, and confident body language.' },
      { label: 'Team Etiquette', detail: 'Active listening, acknowledging others politely, and inviting quiet participants.' },
      { label: 'Initiative & Summary', detail: 'Opening cleanly with definitions or synthesizing key viewpoints at the end.' },
    ],
    strategySteps: [
      {
        step: '01 · Understand & Frame (First 60s)',
        detail: 'Use the first minute of prep to jot down 3 distinct angles: Social, Technical/Economic, and Practical impact.',
      },
      {
        step: '02 · Enter Cleanly',
        detail: 'Do not fight to speak first unless you have a crisp definition. Otherwise, enter after 1–2 speakers by bridging from their point.',
      },
      {
        step: '03 · Build With Frameworks',
        detail: 'Follow PREP: Point → Reason → Example → Point. Keep each turn between 30–45 seconds so the panel remembers your clarity.',
      },
      {
        step: '04 · Conclude Objectively',
        detail: 'When asked to summarize, mention both majority and minority views neutrally without inserting new arguments.',
      },
    ],
    topicsOrQuestions: [
      {
        category: 'Technology & Society',
        prompt: 'AI & Automation: Job Creator or Job Displacer for Fresh Graduates?',
        guidance:
          'Acknowledge displacement of repetitive coding/QA tasks while highlighting higher demand for AI-literate engineers, system integration, and prompt/verification workflows. Cite upskilling over resistance.',
      },
      {
        category: 'Work Culture',
        prompt: 'Remote vs Hybrid vs In-Office Work for Early-Career Engineers',
        guidance:
          'Compare flexibility and cost savings against mentorship speed, peer learning, and onboarding friction for freshers. Conclude with a structured hybrid model.',
      },
      {
        category: 'Business & Ethics',
        prompt: 'Data Privacy vs Personalized User Experience in Consumer Apps',
        guidance:
          'Discuss consent-first design, DPDP/GDPR compliance, anonymization, and long-term user trust versus short-term ad optimization.',
      },
      {
        category: 'Campus / Abstract',
        prompt: 'Are Academic Grades Still Relevant Compared to Practical Skills?',
        guidance:
          'Frame CGPA as proof of consistency and eligibility cutoffs, while projects and problem-solving differentiate candidates in interviews.',
      },
    ],
    dos: [
      'Address the group with eye contact across the circle, not just the moderator.',
      'Use phrases like "Building on what [Name] mentioned..." or "I see another angle here..."',
      'Back claims with one concrete statistic, case study, or real-world example.',
      'Carry a small notepad and pen to track points spoken by others.',
    ],
    donts: [
      'Interrupt mid-sentence, raise your voice, or point fingers.',
      'Use absolute statements ("always", "never", "everyone knows").',
      'Stay completely silent waiting for the "perfect" moment—enter by round 2.',
      'Bring political, religious, or unverified social-media claims.',
    ],
    checklist: [
      'Practice speaking 3 structured points on a random topic in 90 seconds.',
      'Prepare 2–3 current tech/industry examples (Cloud, AI regulation, FinTech/UPI).',
      'Rehearse a crisp 20-second neutral summary format.',
    ],
    relatedLink: { label: 'Practice Coding & Tech', to: '/student/placement/coding-rounds' },
  },

  'technical-interview': {
    title: 'Technical Interview',
    subtitle: 'Demonstrate solid DSA fundamentals, core CS subjects, and deep ownership of your projects.',
    badge: 'Core CS & Problem Solving',
    badgeClass: 'tag-sky',
    accentText: 'text-indigo-300',
    iconBg: 'bg-indigo-500/10 text-indigo-300',
    icon: Code,
    duration: '45 – 60 mins',
    panelSize: '1 – 2 Engineers',
    overview:
      'Technical interviews test how you think aloud, write bug-free code from scratch, trace edge cases, and explain design decisions behind the projects on your resume.',
    evaluationCriteria: [
      { label: 'Problem Solving & DSA', detail: 'Clarifying constraints, brute-force to optimal progression, and Big-O analysis.' },
      { label: 'Core CS Foundations', detail: 'DBMS/SQL, OOPs principles, Operating Systems, and Computer Networks.' },
      { label: 'Project Deep-Dive', detail: 'Architecture, schema choices, API design, trade-offs, and debugging stories.' },
      { label: 'Code Hygiene', detail: 'Meaningful variable names, handling empty/null inputs, and dry-running tests.' },
    ],
    strategySteps: [
      {
        step: '01 · Clarify Before Coding',
        detail: 'Confirm input types, sorted/unsorted state, duplicates, size constraints, and expected return format.',
      },
      {
        step: '02 · Think Out Loud',
        detail: 'State a working brute-force idea first with its time/space complexity, then optimize using hashing, two-pointers, or recursion.',
      },
      {
        step: '03 · Dry Run With Edge Cases',
        detail: 'Trace your written code line-by-line on a normal input, an empty/single-element case, and boundary values.',
      },
      {
        step: '04 · Own Every Resume Line',
        detail: 'Never list a skill or project feature you cannot explain from request flow down to database query.',
      },
    ],
    topicsOrQuestions: [
      {
        category: 'OOP & Language',
        prompt: 'Explain Abstraction vs Encapsulation and Runtime Polymorphism with a real example.',
        guidance:
          'Encapsulation bundles state + controlled access (private fields + getters/validation); Abstraction hides implementation details behind an interface. Show method overriding via a PaymentProcessor interface.',
      },
      {
        category: 'DBMS & SQL',
        prompt: 'What are ACID properties, Indexing trade-offs, and N+1 query issues?',
        guidance:
          'Explain Atomicity, Consistency, Isolation, Durability; B-Tree indexes speed up SELECT/WHERE/JOIN at the cost of slower INSERT/UPDATE and extra disk space; fix N+1 via JOINs or batch queries.',
      },
      {
        category: 'Operating Systems & Networks',
        prompt: 'What happens under the hood when you type a URL in the browser?',
        guidance:
          'Walk through DNS resolution → TCP 3-way handshake → TLS handshake → HTTP request → server routing/DB lookup → HTTP response → browser DOM/CSSOM rendering.',
      },
      {
        category: 'Project Deep-Dive',
        prompt: 'What was the hardest bug or performance bottleneck in your flagship project?',
        guidance:
          'Use Symptom → Root Cause → Measurement → Fix → Impact. Avoid vague answers like "CORS error"; explain exact headers, query indexing, or caching added.',
      },
    ],
    dos: [
      'Explain your reasoning continuously while writing code.',
      'Admit honestly if you do not know a detail, then reason from first principles.',
      'Write clean, modular helper functions when problem logic gets long.',
      'Ask thoughtful technical questions at the end (tech stack, code review, testing).',
    ],
    donts: [
      'Jump straight into coding without discussing constraints or approach.',
      'Stay silent for several minutes while stuck—ask for a small nudge after sharing what you tried.',
      'Bluff about frameworks or libraries you only glanced at.',
      'Ignore time and space complexity when asked if your solution can improve.',
    ],
    checklist: [
      'Revise Arrays, Strings, Hashing, Linked Lists, Stacks/Queues, and basic Trees/Graphs.',
      'Prepare a 2-minute architecture walkthrough for each project on your resume.',
      'Review SQL Joins, GROUP BY/HAVING, Normalization, and OOP pillars.',
    ],
    relatedLink: { label: 'Open Coding & DSA Bank', to: '/student/placement/coding-rounds' },
  },

  'managerial-interview': {
    title: 'Managerial Interview',
    subtitle: 'Prove ownership, conflict resolution, prioritization, and system-level decision making.',
    badge: 'Leadership & Scenarios',
    badgeClass: 'tag-rose',
    accentText: 'text-rose-300',
    iconBg: 'bg-rose-400/10 text-rose-300',
    icon: Briefcase,
    duration: '30 – 45 mins',
    panelSize: 'Engineering / Delivery Manager',
    overview:
      'Managerial rounds bridge technical execution and business delivery. Interviewers assess how you handle tight deadlines, team disagreements, vague requirements, and production failures.',
    evaluationCriteria: [
      { label: 'Ownership & Accountability', detail: 'Taking responsibility for mistakes and following tasks through to completion.' },
      { label: 'Prioritization Under Pressure', detail: 'Balancing scope, quality, and deadlines when multiple tasks compete.' },
      { label: 'Collaboration & Conflict', detail: 'Resolving disagreements constructively with data and empathy.' },
      { label: 'Customer & Product Sense', detail: 'Understanding why a feature matters and how users experience trade-offs.' },
    ],
    strategySteps: [
      {
        step: '01 · Answer With STAR',
        detail: 'Structure behavioral stories clearly: Situation (15%) → Task (15%) → Action YOU took (50%) → Measurable Result (20%).',
      },
      {
        step: '02 · Focus on "I", Not Only "We"',
        detail: 'Acknowledge teammates, then clearly specify the code, coordination, or decision you personally drove.',
      },
      {
        step: '03 · Frame Trade-offs Maturely',
        detail: 'In scenario questions ("deadline tomorrow, 3 bugs open"), classify by severity/user impact, communicate early, and propose a mitigation plan.',
      },
      {
        step: '04 · Show Learning Mindset',
        detail: 'Every setback story should end with a concrete process or habit you changed afterward.',
      },
    ],
    topicsOrQuestions: [
      {
        category: 'Deadline & Scope',
        prompt: 'Your team is 2 days from submission/release and a core feature is still unstable. What do you do?',
        guidance:
          'Assess severity vs workaround, freeze non-critical changes, communicate risk early to stakeholders, isolate the failing path, and focus testing on critical user journeys.',
      },
      {
        category: 'Team Conflict',
        prompt: 'Tell me about a time a teammate strongly disagreed with your technical approach.',
        guidance:
          'Avoid blaming personality. Show how you listed pros/cons objectively (maintainability, performance, timeline), ran a quick prototype or benchmark, and aligned on the best option.',
      },
      {
        category: 'Ambiguity',
        prompt: 'How do you proceed when requirements from a mentor or client are incomplete?',
        guidance:
          'Document assumptions, build a quick wireframe/API contract to validate early, ask targeted clarifying questions in one batch, and iterate in short milestones.',
      },
      {
        category: 'Failure & Recovery',
        prompt: 'Describe a mistake or missed commitment and what changed afterward.',
        guidance:
          'Pick a genuine learning moment (e.g., skipping edge-case tests or underestimating integration time), explain immediate recovery steps, and highlight the safeguard you now use.',
      },
    ],
    dos: [
      'Quantify results wherever possible (reduced load time, zero missed milestones, users tested).',
      'Show curiosity about team workflows, agile ceremonies, and onboarding expectations.',
      'Stay calm when challenged on a scenario answer—defend calmly with reasoning or adapt if new constraints are added.',
      'Keep 4–5 distinct real stories from projects, hackathons, or internships ready.',
    ],
    donts: [
      'Badmouth teammates, college faculty, or past project partners.',
      'Give hypothetical "I would probably..." answers when asked for past real experiences.',
      'Claim you have never made a mistake or never faced a disagreement.',
      'Treat managerial rounds casually—prepare just as seriously as technical rounds.',
    ],
    checklist: [
      'Write down 4 STAR stories: Teamwork/Conflict, Tight Deadline, Initiative, and Setback.',
      'Review your flagship project from a product/user perspective (who uses it, main risks).',
      'Prepare 2 questions specifically for an Engineering Manager.',
    ],
    relatedLink: { label: 'Review Your Resume', to: '/student/resume' },
  },

  'hr-interview': {
    title: 'HR Interview',
    subtitle: 'Communicate motivation, cultural alignment, self-awareness, and readiness for the role.',
    badge: 'Personality & Fit',
    badgeClass: 'tag-lime',
    accentText: 'text-teal-300',
    iconBg: 'bg-teal-400/10 text-teal-300',
    icon: MessageCircle,
    duration: '15 – 30 mins',
    panelSize: 'HR / Talent Acquisition',
    overview:
      'Often the final gate before an offer, the HR interview verifies your genuine interest in the company, communication polish, adaptability, relocation/shift readiness, and long-term consistency.',
    evaluationCriteria: [
      { label: 'Authenticity & Clarity', detail: 'Consistent, honest answers aligned with your resume and academic journey.' },
      { label: 'Company & Role Research', detail: 'Knowing the company’s products, values, and why this role fits your goals.' },
      { label: 'Attitude & Coachability', detail: 'Enthusiasm to learn new stacks, accept feedback, and work across teams.' },
      { label: 'Logistics Alignment', detail: 'Clear alignment on location, joining timeline, bond/internship terms, and policies.' },
    ],
    strategySteps: [
      {
        step: '01 · Nail "Tell Me About Yourself"',
        detail: 'Follow Present → Past → Future in 60–90 seconds: current degree/skills → key project/internship → why this role excites you.',
      },
      {
        step: '02 · Tailor "Why This Company?"',
        detail: 'Connect one specific product, engineering practice, or domain of the company to skills you have already demonstrated.',
      },
      {
        step: '03 · Frame Weaknesses Constructively',
        detail: 'Pick a real, non-disqualifying area (e.g., over-polishing UI details or public speaking) and emphasize concrete steps improving it.',
      },
      {
        step: '04 · Ask Smart Closing Questions',
        detail: 'Always have 1–2 genuine questions about onboarding, growth paths, or culture ready when asked "Any questions for us?"',
      },
    ],
    topicsOrQuestions: [
      {
        category: 'Introduction',
        prompt: 'Tell me about yourself.',
        guidance:
          'Keep it crisp and professional—skip childhood details. Highlight degree, core stack, 1 impactful project outcome, and enthusiasm for solving real-world engineering problems.',
      },
      {
        category: 'Motivation',
        prompt: 'Why should we hire you / Why do you want to join our company?',
        guidance:
          'Combine 3 pillars: strong foundation in problem-solving, hands-on delivery in projects, and alignment with the company’s tech ecosystem or domain.',
      },
      {
        category: 'Self-Awareness',
        prompt: 'What are your biggest strengths and one area of improvement?',
        guidance:
          'Back strengths with evidence ("structured debugging—reduced API latency in project X"). Pair your weakness with active mitigation.',
      },
      {
        category: 'Career & Flexibility',
        prompt: 'Where do you see yourself in 3–5 years? Are you open to relocation or learning a new stack?',
        guidance:
          'Show commitment to growing into a dependable full-stack/core contributor and taking ownership of larger modules. Be upfront and positive about flexibility.',
      },
    ],
    dos: [
      'Research the company website, recent launches, and job description before entering.',
      'Maintain warm posture, steady smile, and clear audio/lighting if virtual.',
      'Keep resume dates, percentages, and project facts 100% consistent.',
      'Thank the interviewer sincerely and confirm next steps politely.',
    ],
    donts: [
      'Recite generic memorized answers copied word-for-word from blogs.',
      'Bring up salary/CTC abruptly before the HR introduces compensation details.',
      'Say "I have no questions" at the end—it signals low curiosity.',
      'Contradict earlier technical or resume statements.',
    ],
    checklist: [
      'Rehearse a crisp 75-second self-introduction out loud twice.',
      'Note 3 specific facts about the target company and role.',
      'Check academic documents, ID proofs, and resume consistency.',
    ],
    relatedLink: { label: 'Check Registration Guide', to: '/student/placement/registration' },
  },
}

export default function PlacementRoundGuide({ roundKey }) {
  const { user } = useAuth()
  const guide = ROUND_GUIDES[roundKey] || ROUND_GUIDES['group-discussion']
  const [openIdx, setOpenIdx] = useState(0)
  const [checkedItems, setCheckedItems] = useState({})

  const Icon = guide.icon

  const toggleCheck = (index) => {
    setCheckedItems((prev) => ({
      ...prev,
      [`${roundKey}-${index}`]: !prev[`${roundKey}-${index}`],
    }))
  }

  return (
    <div className="p-6 max-w-none w-full space-y-6 animate-fade-up">
      {/* Breadcrumb */}
      <nav className="text-xs font-500 text-ink-400 flex flex-wrap items-center gap-2">
        <Link to="/student" className="hover:text-lime-300 transition-colors">Dashboard</Link>
        <span className="text-ink-600">/</span>
        <Link to="/student/placement/on-campus" className="hover:text-lime-300 transition-colors">Placement Preparation</Link>
        <span className="text-ink-600">/</span>
        <span className="text-ink-200">{guide.title}</span>
      </nav>

      {/* Back Link */}
      <div>
        <Link
          to="/student/placement/on-campus"
          className="inline-flex items-center gap-2 text-ink-400 hover:text-lime-300 transition-colors text-sm font-500"
        >
          <ArrowLeft size={16} /> Back to On-Campus Rounds
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-ink-800 pb-4">
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${guide.iconBg}`}>
            <Icon size={24} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className={`${guide.badgeClass} badge text-[11px] font-600`}>{guide.badge}</span>
              <span className="text-xs text-ink-500">Typical Duration: {guide.duration}</span>
              <span className="text-xs text-ink-600">•</span>
              <span className="text-xs text-ink-500">Panel: {guide.panelSize}</span>
            </div>
            <h1 className="page-title text-2xl md:text-3xl">{guide.title}</h1>
            <p className="text-ink-400 mt-1 text-sm max-w-2xl">{guide.subtitle}</p>
          </div>
        </div>
        {user?.department && (
          <div className="shrink-0">
            <span className="tag-lime badge text-sm font-600 px-3 py-1.5 capitalize">{user.department}</span>
          </div>
        )}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-6">
          {/* Overview & Evaluation Criteria */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${guide.iconBg}`}>
                <Compass size={18} />
              </div>
              <h2 className="text-lg font-bold text-ink-50">1. What Interviewers Evaluate</h2>
            </div>
            <p className="text-sm text-ink-300 leading-relaxed">{guide.overview}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {guide.evaluationCriteria.map((item) => (
                <div key={item.label} className="bg-ink-800/40 p-4 rounded-xl border border-ink-800 space-y-1">
                  <h3 className={`text-sm font-semibold ${guide.accentText}`}>{item.label}</h3>
                  <p className="text-xs text-ink-300 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Step-by-step Strategy */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-lime-400/10 rounded-xl flex items-center justify-center text-lime-300">
                <Lightbulb size={18} />
              </div>
              <h2 className="text-lg font-bold text-ink-50">2. Winning Preparation Strategy</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {guide.strategySteps.map((s) => (
                <div key={s.step} className="bg-ink-950/70 p-4 rounded-xl border border-ink-800 space-y-1.5">
                  <h3 className="text-xs font-700 uppercase tracking-wider text-lime-300">{s.step}</h3>
                  <p className="text-xs text-ink-300 leading-relaxed">{s.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Frequently Asked Questions / Topics Accordion */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-sky-400/10 rounded-xl flex items-center justify-center text-sky-300">
                <HelpCircle size={18} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-ink-50">3. Frequently Asked Prompts & Answer Frameworks</h2>
                <p className="text-xs text-ink-400">Click any question to expand the recommended structure.</p>
              </div>
            </div>

            <div className="space-y-2.5">
              {guide.topicsOrQuestions.map((item, idx) => {
                const isOpen = openIdx === idx
                return (
                  <div
                    key={item.prompt}
                    className="rounded-xl border border-ink-800 bg-ink-900/50 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-ink-800/40 transition-colors"
                    >
                      <div className="space-y-0.5">
                        <span className={`text-[11px] font-600 uppercase tracking-wider ${guide.accentText}`}>
                          {item.category}
                        </span>
                        <p className="text-sm font-600 text-ink-100">{item.prompt}</p>
                      </div>
                      <ChevronDown
                        size={16}
                        className={`shrink-0 text-ink-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-lime-300' : ''}`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-4 pt-1 border-t border-ink-800/70 bg-ink-950/50 text-xs text-ink-300 leading-relaxed">
                        <span className="font-600 text-lime-300">Approach: </span>
                        {item.guidance}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Do's, Don'ts, Readiness Checklist */}
        <div className="space-y-6">
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={18} className="text-lime-400 shrink-0" />
              <h2 className="text-base font-bold text-ink-50">Do&apos;s</h2>
            </div>
            <ul className="space-y-2 text-xs text-ink-300">
              {guide.dos.map((item) => (
                <li key={item} className="flex items-start gap-2 bg-ink-950/60 p-2.5 rounded-lg border border-ink-800/80">
                  <span className="w-1.5 h-1.5 rounded-full bg-lime-400 mt-1.5 shrink-0" />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldAlert size={18} className="text-rose-400 shrink-0" />
              <h2 className="text-base font-bold text-ink-50">Avoid These Mistakes</h2>
            </div>
            <ul className="space-y-2 text-xs text-ink-300">
              {guide.donts.map((item) => (
                <li key={item} className="flex items-start gap-2 bg-ink-950/60 p-2.5 rounded-lg border border-ink-800/80">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 mt-1.5 shrink-0" />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-6 space-y-4">
            <h2 className="text-base font-bold text-ink-50">Quick Readiness Checklist</h2>
            <div className="space-y-2">
              {guide.checklist.map((item, idx) => {
                const checked = !!checkedItems[`${roundKey}-${idx}`]
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleCheck(idx)}
                    className={`w-full text-left flex items-start gap-2.5 p-2.5 rounded-lg border text-xs transition-colors ${
                      checked
                        ? 'bg-lime-400/10 border-lime-400/30 text-lime-200'
                        : 'bg-ink-950/60 border-ink-800 text-ink-300 hover:border-ink-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      readOnly
                      className="mt-0.5 accent-lime-400 cursor-pointer"
                    />
                    <span className={checked ? 'line-through opacity-80' : ''}>{item}</span>
                  </button>
                )
              })}
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <Link
                to={guide.relatedLink.to}
                className="btn-primary text-xs py-2.5 px-4 inline-flex items-center justify-center gap-1.5"
              >
                <span>{guide.relatedLink.label}</span>
                <ChevronRight size={14} />
              </Link>
              <Link
                to="/student/placement/on-campus"
                className="btn-ghost text-xs py-2 px-4 inline-flex items-center justify-center gap-1.5 border border-ink-800"
              >
                <span>All Placement Rounds</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
