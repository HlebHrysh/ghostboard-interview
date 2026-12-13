export type CandidateLevel = 'junior' | 'middle' | 'senior' | 'lead';

export interface PetProject {
  id: string;
  name: string;
  description: string;
  keyHighlight: string;
}

export interface AiDirectives {
  responseLength: 'ultra-concise' | 'structured' | 'bullets';
  toneOfVoice: 'authoritative' | 'pragmatic' | 'star';
  engineeringFocus: 'architecture' | 'clean_code' | 'business_impact';
  guardrails: string[];
  customNuances: string;
}

export interface CandidateProfile {
  name?: string;
  age?: number;
  level?: CandidateLevel;
  role: string;
  targetCompany?: string;
  techStack: string[];
  petProjects: PetProject[];
  customContext: string;
  cvContext?: string;
  jobDescription?: string;
  aiDirectives?: AiDirectives;
  customNuances?: string;
  speakingStyle?: string;
  speakingStyleBrief?: string;
  primaryStack?: string;
}

export const DEFAULT_AI_DIRECTIVES: AiDirectives = {
  responseLength: 'ultra-concise',
  toneOfVoice: 'authoritative',
  engineeringFocus: 'architecture',
  guardrails: ['no_fluff', 'show_tradeoffs'],
  customNuances: '',
};

export const DEFAULT_CANDIDATE_PROFILE: CandidateProfile = {
  name: 'Candidate',
  age: 26,
  level: 'middle',
  role: 'Full-Stack Developer (React / TypeScript / Node.js)',
  targetCompany: '',
  techStack: [
    'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js',
    'PostgreSQL', 'Docker', 'REST API', 'Tailwind CSS', 'Git'
  ],
  petProjects: [],
  customContext: 'Software Engineer with strong fundamentals in clean architecture, performance optimization, and scalable modern software development.',
  cvContext: '',
  jobDescription: '',
  customNuances: '',
  speakingStyle: '',
  speakingStyleBrief: '',
  aiDirectives: DEFAULT_AI_DIRECTIVES,
};

export interface RolePresetItem extends Partial<CandidateProfile> {
  category: 'frontend' | 'backend' | 'fullstack' | 'mobile' | 'cloud' | 'qa_data' | 'management';
  label: string;
}

export const ROLE_PRESETS: Record<string, RolePresetItem> = {
  frontend: {
    category: 'frontend',
    label: 'Frontend (React / TS)',
    role: 'Frontend Developer (React / Next.js / TypeScript)',
    techStack: [
      'TypeScript', 'JavaScript', 'React 19', 'Next.js (App Router)',
      'Tailwind CSS', 'React Query', 'Zustand', 'Vite',
      'HTML5', 'CSS3', 'REST API', 'GraphQL', 'Webpack', 'Git'
    ],
    petProjects: [
      {
        id: 'fe_p1',
        name: 'High-Performance SaaS Dashboard',
        description: 'Next.js 16 App Router web application with Server Components, Tailwind CSS and Zustand state management',
        keyHighlight: '99/100 Lighthouse performance, sub-50ms client navigation, optimistic mutations'
      }
    ],
    customContext: 'Frontend Engineer focused on modern React, component architecture, rendering performance, TypeScript type safety, and responsive UI design.'
  },
  python_backend: {
    category: 'backend',
    label: 'Python Backend',
    role: 'Python Backend Developer (FastAPI / Django)',
    techStack: [
      'Python', 'FastAPI', 'Django', 'Django REST Framework (DRF)',
      'PostgreSQL', 'SQLAlchemy 2.0', 'Alembic', 'Pydantic v2',
      'Celery', 'Redis', 'Docker', 'Linux', 'Asyncio', 'Git'
    ],
    petProjects: [
      {
        id: 'py_p1',
        name: 'Asynchronous API Microservices',
        description: 'FastAPI microservices with PostgreSQL, Redis caching, and Celery background task queue',
        keyHighlight: 'Sub-30ms response times, B-Tree index optimization, rate limiting with Redis'
      }
    ],
    customContext: 'Python Backend Developer with deep expertise in Asyncio, FastAPI/Django, relational database design (PostgreSQL), background workers, and clean code.'
  },
  nodejs_backend: {
    category: 'backend',
    label: 'Node.js / NestJS',
    role: 'Node.js / NestJS Backend Developer',
    techStack: [
      'TypeScript', 'Node.js', 'NestJS', 'Express', 'Prisma ORM',
      'TypeORM', 'PostgreSQL', 'Redis', 'Docker', 'Microservices',
      'Fastify', 'Jest', 'REST API', 'Git'
    ],
    petProjects: [
      {
        id: 'node_p1',
        name: 'Scalable NestJS Microservice Platform',
        description: 'Modular enterprise architecture with NestJS, Prisma ORM, PostgreSQL and Redis pub/sub',
        keyHighlight: 'Dependency injection, clean hexagonal architecture, automated integration tests'
      }
    ],
    customContext: 'Node.js/TypeScript Backend Engineer experienced in NestJS, Express, microservices, REST/GraphQL APIs, and database performance.'
  },
  java_backend: {
    category: 'backend',
    label: 'Java / Spring Boot',
    role: 'Java / Spring Boot Backend Developer',
    techStack: [
      'Java 21', 'Spring Boot 3', 'Spring Security', 'Hibernate / JPA',
      'PostgreSQL', 'Apache Kafka', 'Redis', 'Docker',
      'Maven', 'Gradle', 'JUnit 5', 'Microservices', 'Git'
    ],
    petProjects: [
      {
        id: 'java_p1',
        name: 'High-Throughput Financial Event Processing',
        description: 'Spring Boot 3 microservice with Kafka event streaming, Hibernate JPA and PostgreSQL',
        keyHighlight: 'Idempotent Kafka consumers, distributed locking with Redis, high-throughput ACID transactions'
      }
    ],
    customContext: 'Java Backend Engineer specializing in Spring Boot, JVM internals, concurrency, Hibernate optimization, and distributed microservices.'
  },
  golang_backend: {
    category: 'backend',
    label: 'Go (Golang)',
    role: 'Go (Golang) Backend Developer',
    techStack: [
      'Go (Golang)', 'Goroutines', 'Channels', 'Gin', 'Fiber',
      'gRPC', 'Protobuf', 'PostgreSQL', 'Redis', 'Docker',
      'Kafka', 'Microservices', 'Linux', 'Git'
    ],
    petProjects: [
      {
        id: 'go_p1',
        name: 'Low-Latency Real-Time Telemetry Engine',
        description: 'High-throughput Go service using Goroutines, worker pools and gRPC streaming',
        keyHighlight: 'Processes 50k+ events/sec with minimal memory allocation and zero GC pauses'
      }
    ],
    customContext: 'Go Engineer with strong focus on high-performance concurrent systems, low-latency microservices, gRPC, and clean idiomatic Go.'
  },
  dotnet_backend: {
    category: 'backend',
    label: '.NET / C# Backend',
    role: '.NET / C# Backend Developer',
    techStack: [
      'C#', '.NET 8/9', 'ASP.NET Core', 'Entity Framework Core',
      'LINQ', 'SQL Server', 'Azure', 'Docker', 'Redis',
      'MediatR', 'Clean Architecture', 'Git'
    ],
    petProjects: [
      {
        id: 'net_p1',
        name: 'Enterprise Billing & Subscription Platform',
        description: 'ASP.NET Core Web API with Clean Architecture, EF Core, and MediatR CQRS pattern',
        keyHighlight: 'Asynchronous event handling, compiled EF queries, resilient Azure cloud deployment'
      }
    ],
    customContext: '.NET/C# Developer focused on ASP.NET Core, CQRS/Clean Architecture, Entity Framework optimization, and scalable enterprise cloud services.'
  },
  fullstack: {
    category: 'fullstack',
    label: 'Full-Stack Developer',
    role: 'Full-Stack Developer (React / Node / Python)',
    techStack: [
      'TypeScript', 'JavaScript', 'React', 'Next.js', 'Node.js',
      'Python', 'PostgreSQL', 'Docker', 'Tailwind CSS',
      'REST API', 'GraphQL', 'Git'
    ],
    petProjects: [
      {
        id: 'fs_p1',
        name: 'Collaborative Workspace Platform',
        description: 'Real-time multi-tenant SaaS with Next.js frontend, Node/Python API, and PostgreSQL',
        keyHighlight: 'WebSocket synchronization, optimistic UI updates, containerized CI/CD workflow'
      }
    ],
    customContext: 'Full-Stack Software Engineer bridging modern React/TypeScript frontends with robust backend APIs, databases, and containerized deployments.'
  },
  ios_mobile: {
    category: 'mobile',
    label: 'iOS (Swift / SwiftUI)',
    role: 'iOS Developer (Swift / SwiftUI)',
    techStack: [
      'Swift', 'SwiftUI', 'UIKit', 'Combine', 'CoreData',
      'Swift Concurrency', 'Xcode', 'MVVM', 'TestFlight', 'Git'
    ],
    petProjects: [
      {
        id: 'ios_p1',
        name: 'Offline-First iOS Productivity App',
        description: 'Modern SwiftUI application with Swift Concurrency, CoreData persistence and Combine reactive bindings',
        keyHighlight: '60fps smooth scrolling, background sync, dynamic Island and widget integration'
      }
    ],
    customContext: 'iOS Developer creating polished, native mobile applications with SwiftUI, Swift Concurrency, clean MVVM architecture, and Apple HIG guidelines.'
  },
  android_mobile: {
    category: 'mobile',
    label: 'Android (Kotlin)',
    role: 'Android Developer (Kotlin / Jetpack Compose)',
    techStack: [
      'Kotlin', 'Jetpack Compose', 'Coroutines', 'Flow', 'Retrofit',
      'Room', 'Hilt / Dagger', 'Clean Architecture', 'MVI / MVVM', 'Git'
    ],
    petProjects: [
      {
        id: 'and_p1',
        name: 'Social Fitness Android App',
        description: 'Jetpack Compose app with Kotlin Coroutines/Flow, Room database and Hilt dependency injection',
        keyHighlight: 'Unidirectional data flow (MVI), offline cache-first architecture, smooth declarative UI'
      }
    ],
    customContext: 'Android Engineer specializing in modern native Android development with Jetpack Compose, Kotlin Coroutines, and clean architectural patterns.'
  },
  flutter_mobile: {
    category: 'mobile',
    label: 'Flutter / Cross-Platform',
    role: 'Cross-Platform Mobile Developer (Flutter / React Native)',
    techStack: [
      'Flutter', 'Dart', 'React Native', 'TypeScript', 'BLoC',
      'Provider', 'Riverpod', 'REST API', 'SQLite', 'Firebase', 'Git'
    ],
    petProjects: [
      {
        id: 'fl_p1',
        name: 'Cross-Platform FinTech Wallet',
        description: 'Flutter application with BLoC state management, biometric auth, and local SQLite caching',
        keyHighlight: 'Unified 100% shared code for iOS and Android, 60fps animations'
      }
    ],
    customContext: 'Mobile Developer specializing in cross-platform mobile apps with Flutter and React Native.'
  },
  devops: {
    category: 'cloud',
    label: 'DevOps / SRE',
    role: 'DevOps / Infrastructure Engineer',
    techStack: [
      'Kubernetes', 'Docker', 'Terraform', 'AWS', 'GCP',
      'CI/CD', 'GitHub Actions', 'Prometheus', 'Grafana', 'Linux', 'Bash', 'Git'
    ],
    petProjects: [
      {
        id: 'do_p1',
        name: 'GitOps Multi-Cluster Infrastructure',
        description: 'Declarative Kubernetes cluster deployment with Terraform, ArgoCD and automated monitoring',
        keyHighlight: 'Zero-downtime rolling updates, automated canary deployments, sub-1s alert resolution'
      }
    ],
    customContext: 'DevOps Engineer focused on Kubernetes orchestration, immutable infrastructure-as-code, high-availability architecture, and observability.'
  },
  qa_automation: {
    category: 'cloud',
    label: 'QA Automation Engineer',
    role: 'QA Automation Engineer (Python / TS)',
    techStack: [
      'Playwright', 'Cypress', 'Selenium', 'TypeScript', 'Python',
      'Pytest', 'Jest', 'Allure', 'Docker', 'CI/CD', 'Git'
    ],
    petProjects: [
      {
        id: 'qa_p1',
        name: 'Enterprise End-to-End Test Framework',
        description: 'Parallelized Playwright test automation suite integrated with GitHub Actions and Allure reports',
        keyHighlight: 'Reduced test run from 45m to 4m with parallel sharding, 99.8% test stability'
      }
    ],
    customContext: 'QA Automation Engineer designing robust test automation frameworks for Web and API.'
  },
  data_engineer: {
    category: 'qa_data',
    label: 'Data Engineer',
    role: 'Data Engineer (Python / Spark / SQL)',
    techStack: [
      'Python', 'Apache Spark', 'Airflow', 'SQL', 'PostgreSQL',
      'ClickHouse', 'Kafka', 'dbt', 'Docker', 'AWS S3', 'Git'
    ],
    petProjects: [
      {
        id: 'de_p1',
        name: 'Real-Time Event Streaming ETL Pipeline',
        description: 'Kafka event ingestion to ClickHouse and PostgreSQL with dbt transformation models',
        keyHighlight: 'Processes 250M daily events with sub-second analytical query response'
      }
    ],
    customContext: 'Data Engineer building scalable data pipelines, streaming architectures, and analytics infrastructure.'
  },
  data_science: {
    category: 'qa_data',
    label: 'Data Scientist / ML Engineer',
    role: 'Data Scientist / Machine Learning Engineer',
    techStack: [
      'Python', 'PyTorch', 'TensorFlow', 'Scikit-Learn', 'Pandas',
      'NumPy', 'FastAPI', 'MLflow', 'Docker', 'SQL', 'Git'
    ],
    petProjects: [
      {
        id: 'ds_p1',
        name: 'Production LLM Embedding & Retrieval System',
        description: 'Semantic vector search pipeline with FAISS, Sentence Transformers and FastAPI inference server',
        keyHighlight: 'Sub-20ms retrieval over 1M documents, automated MLflow model evaluation'
      }
    ],
    customContext: 'ML Engineer specializing in practical machine learning, deep learning models, embeddings, and MLOps.'
  },
  system_architect: {
    category: 'management',
    label: 'Solutions / System Architect',
    role: 'System Architect / Enterprise Solutions Architect',
    techStack: [
      'System Architecture', 'Microservices', 'Event-Driven Architecture', 'Cloud Architecture (AWS/GCP)',
      'High-Load', 'Distributed Systems', 'PostgreSQL', 'Kafka', 'Docker', 'Kubernetes', 'Security'
    ],
    petProjects: [
      {
        id: 'sa_p1',
        name: 'High-Availability Distributed Banking Core',
        description: 'Event-driven architecture with CQRS, event sourcing, distributed transactions, and active-active DR',
        keyHighlight: '99.999% uptime SLA, sub-25ms global transactions, zero data loss guarantee'
      }
    ],
    customContext: 'System Architect designing resilient, distributed, high-throughput software architectures.'
  },
  product_manager: {
    category: 'management',
    label: 'Technical Product Manager',
    role: 'Technical Product Manager (TPM)',
    techStack: [
      'Product Strategy', 'Agile / Scrum', 'Roadmapping', 'User Research',
      'SQL', 'Data Analytics', 'A/B Testing', 'System Architecture Fundamentals', 'Jira'
    ],
    petProjects: [
      {
        id: 'pm_p1',
        name: 'Self-Serve B2B Onboarding Engine',
        description: 'End-to-end redesign of enterprise customer onboarding flow with data-driven funnel optimization',
        keyHighlight: 'Increased activation rate by 34% and reduced time-to-first-value from 14 days to 2 hours'
      }
    ],
    customContext: 'Technical Product Manager aligning product discovery, engineering delivery, metrics, and business ROI.'
  },
  uiux_designer: {
    category: 'management',
    label: 'UI/UX Product Designer',
    role: 'Lead UI/UX & Product Designer',
    techStack: [
      'Figma', 'Design Systems', 'User Research', 'Prototyping',
      'Design Tokens', 'HTML/CSS Basics', 'Usability Testing', 'Interaction Design'
    ],
    petProjects: [
      {
        id: 'ux_p1',
        name: 'Enterprise Design System & Dashboard Redesign',
        description: 'Comprehensive design system in Figma with 50+ reusable components, tokens, and WCAG AA accessibility',
        keyHighlight: 'Boosted design-to-development velocity by 40% and improved usability task success to 95%'
      }
    ],
    customContext: 'Product Designer bridging user empathy, data-driven UX research, design systems, and pixel-perfect UI execution.'
  },
  cybersecurity: {
    category: 'management',
    label: 'Cybersecurity Engineer',
    role: 'Cybersecurity / AppSec Engineer',
    techStack: [
      'OWASP Top 10', 'AppSec', 'Penetration Testing', 'Network Security',
      'Cryptography', 'IAM', 'SOC2 / ISO 27001', 'SIEM / Splunk', 'Burp Suite', 'Linux', 'Docker', 'Git'
    ],
    petProjects: [
      {
        id: 'sec_p1',
        name: 'Automated CI/CD Vulnerability & SAST/DAST Pipeline',
        description: 'Security scanning integration into CI/CD using Semgrep, Trivy, and OWASP ZAP automation',
        keyHighlight: 'Automated remediation of CVEs before deployment, zero critical vulnerabilities in production'
      }
    ],
    customContext: 'Security Engineer with strong foundation in application security (AppSec), threat modeling, secure code review, and cloud infrastructure hardening.'
  },
};

export const CANDIDATE_PROFILE_STORAGE_KEY = 'ghostboard_candidate_profile';

export function getStoredCandidateProfile(): CandidateProfile {
  if (typeof window === 'undefined') return DEFAULT_CANDIDATE_PROFILE;
  try {
    const raw = localStorage.getItem(CANDIDATE_PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_CANDIDATE_PROFILE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_CANDIDATE_PROFILE,
      ...parsed,
      level: (parsed.level as CandidateLevel) || 'middle',
      customNuances: parsed.customNuances || parsed.aiDirectives?.customNuances || DEFAULT_CANDIDATE_PROFILE.customNuances,
      speakingStyle: parsed.speakingStyle || '',
      speakingStyleBrief: parsed.speakingStyleBrief || '',
      petProjects: Array.isArray(parsed.petProjects) ? parsed.petProjects : DEFAULT_CANDIDATE_PROFILE.petProjects,
      techStack: Array.isArray(parsed.techStack) ? parsed.techStack : DEFAULT_CANDIDATE_PROFILE.techStack,
      aiDirectives: {
        ...DEFAULT_AI_DIRECTIVES,
        ...(parsed.aiDirectives || {}),
      },
    };
  } catch {
    return DEFAULT_CANDIDATE_PROFILE;
  }
}

/**
 * Compiles user's behavioral chips and custom wishes into the final system prompt directive.
 */
export function compileAiDirectivesToPrompt(directives: AiDirectives, _role: string, level: CandidateLevel): string {
  const parts: string[] = [];

  if (directives.responseLength === 'ultra-concise') {
    parts.push('• LENGTH: ULTRA-CONCISE (1-2 punchy sentences, zero filler, immediate spoken punchline).');
  } else if (directives.responseLength === 'bullets') {
    parts.push('• STRUCTURE: BULLET POINTS ONLY (3 structured bullets with bold technical keywords).');
  } else {
    parts.push('• STRUCTURE: STRUCTURED & IN-DEPTH (Clear opening summary + technical architecture breakdown).');
  }

  if (directives.toneOfVoice === 'authoritative') {
    parts.push(`• TONE: AUTHORITATIVE ${level.toUpperCase()} ARCHITECT (Deep confidence, reference trade-offs and runtime internals).`);
  } else if (directives.toneOfVoice === 'pragmatic') {
    parts.push('• TONE: PRAGMATIC & DIRECT (No textbook definitions, focus strictly on practical production experience).');
  } else {
    parts.push('• TONE: STAR METHOD STORYTELLER (Situation, Task, Action taken, measurable Result).');
  }

  if (directives.engineeringFocus === 'architecture') {
    parts.push('• FOCUS: SYSTEM ARCHITECTURE & BOTTLENECK MITIGATION (Latency, caching, concurrency, scalability).');
  } else if (directives.engineeringFocus === 'clean_code') {
    parts.push('• FOCUS: CLEAN CODE & ALGORITHMIC RIGOR (Type safety, SOLID principles, complexity, modular design).');
  } else {
    parts.push('• FOCUS: BUSINESS IMPACT & VELOCITY (Product delivery, ROI, failure recovery, maintainability).');
  }

  if (directives.guardrails?.includes('no_fluff')) {
    parts.push('• GUARDRAIL: STRICTLY FORBIDDEN: "Sure!", "Great question!", "Under the hood", "Basically", "In essence".');
  }
  if (directives.guardrails?.includes('challenge_weak')) {
    parts.push('• GUARDRAIL: CHALLENGE WEAK ASSUMPTIONS: Politely clarify edge cases or suboptimal problem framings.');
  }
  if (directives.guardrails?.includes('show_tradeoffs')) {
    parts.push('• GUARDRAIL: ALWAYS STATE TRADE-OFFS: Mention pros vs. cons of chosen data structures or libraries.');
  }

  if (directives.customNuances?.trim()) {
    parts.push(`• CUSTOM CANDIDATE DIRECTIVES: ${directives.customNuances.trim()}`);
  }

  return parts.join('\n');
}
