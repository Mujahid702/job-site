"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Award,
  Zap,
  TrendingUp,
  Bot,
  User,
  Send,
  Check,
  Copy,
  Plus,
  FileText,
  Download,
  AlertTriangle,
  Server,
  DollarSign,
  Compass,
  Cpu,
  Layers,
  Calendar,
  BookOpen,
  Eye,
  GitBranch,
  Play,
  Sparkles,
  Sliders,
  Code,
  CheckCircle2,
  FileCheck
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CompanyProfile, getProjectCompanies, getStudentProjects, saveStudentProject, StudentProject } from "@/lib/db/projects";
import { ROLE_PROJECT_SUGGESTIONS, compileLocalBlueprint } from "@/lib/project-fallback-presets";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/Toast";
import AiLoader from "@/components/ui/AiLoader";
import { getScopedKey } from "@/lib/security/LocalStorage";
import RemainingUsageBadge from "./RemainingUsageBadge";
import UpgradeBanner from "./UpgradeBanner";

export default function ProjectOS() {
  const { showToast } = useToast();
  const [activeSubTab, setActiveSubTab] = useState<string>("discovery");
  const [userId, setUserId] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState<boolean>(false);

  // Core State
  const [companies, setCompanies] = useState<CompanyProfile[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [targetRole, setTargetRole] = useState<string>("Full Stack Developer");
  const [targetCompany, setTargetCompany] = useState<string>("Google");
  const [projectDifficulty, setProjectDifficulty] = useState<"All" | "Beginner" | "Intermediate" | "Advanced">("All");
  const [interestArea, setInterestArea] = useState<string>("");

  // Loaded Blueprint & History
  const [blueprint, setBlueprint] = useState<any>(null);
  const [savedProjects, setSavedProjects] = useState<StudentProject[]>([]);
  const [generating, setGenerating] = useState(false);

  // Copilot States
  const [copilotMessages, setCopilotMessages] = useState<Array<{ id: string; role: "user" | "copilot"; content: string }>>([
    {
      id: "welcome",
      role: "copilot",
      content: "Hello! I am your **Project Intelligence Coach**. I can help you evaluate code structures, explain sharding tradeoffs for databases, optimize deployment pipelines, or practice STAR interview answers. What are we architecting today?"
    }
  ]);
  const [copilotInput, setCopilotInput] = useState("");
  const [copilotLoading, setCopilotLoading] = useState(false);

  // Details Tabs Inside Studio
  const [activeArchTab, setActiveArchTab] = useState<string>("overview");
  const [activeDocTab, setActiveDocTab] = useState<string>("readme");
  const [activeRoadmapTab, setActiveRoadmapTab] = useState<string>("learning");
  const [activeQuestionCategory, setActiveQuestionCategory] = useState<string>("all");

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [completedTasks, setCompletedTasks] = useState<Record<string, boolean>>({});
  const [expandedPhase, setExpandedPhase] = useState<number | null>(0);

  const [simulatingPhaseIdx, setSimulatingPhaseIdx] = useState<number | null>(null);
  const [liveLogs, setLiveLogs] = useState<string[]>([]);

  // Discover Engine Auto-scroll Ref & Tracking
  const configuredBuildRef = useRef<HTMLDivElement>(null);
  const wasGeneratingRef = useRef<boolean>(false);

  // Documentation Preview & Segmentation States
  const [readmeViewMode, setReadmeViewMode] = useState<"preview" | "raw">("preview");
  const [selectedTone, setSelectedTone] = useState<"Professional" | "Technical" | "Impact-oriented" | "Achievement-focused" | "Concise">("Professional");
  const [selectedLength, setSelectedLength] = useState<"Short" | "Medium" | "Detailed">("Medium");

  // Auto-scroll smoothly to generated project content once build completes
  useEffect(() => {
    if (wasGeneratingRef.current && !generating && blueprint) {
      const timer = setTimeout(() => {
        if (configuredBuildRef.current) {
          configuredBuildRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
    wasGeneratingRef.current = generating;
  }, [generating, blueprint]);

  // Download README.md file
  const handleDownloadReadme = () => {
    const readmeContent = blueprint?.documentation?.readme || "";
    if (!readmeContent) return;
    const blob = new Blob([readmeContent], { type: "text/markdown;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `README_${(blueprint.title || "project").toLowerCase().replace(/[^a-z0-9]/g, "_")}.md`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast("README.md downloaded successfully!", "success");
  };

  // Export Complete Architecture Specification
  const handleExportArchSpec = () => {
    if (!blueprint?.architecture) return;
    const arch = blueprint.architecture;
    const spec = `# Architecture Specification: ${blueprint.title}

## Target Alignment
- **Target Role:** ${targetRole}
- **Target Company:** ${targetCompany}
- **Architecture Level:** ${projectDifficulty === "All" ? "Production Standard" : projectDifficulty}

## 1. High-Level Architecture Overview
${arch.highLevel || ""}

${arch.systemOverview || ""}

## 2. End-to-End Request Lifecycle
${arch.architectureFlow || ""}

## 3. Technology Stack
- **Frontend:** ${blueprint.techStack?.frontend || ""}
- **Backend:** ${blueprint.techStack?.backend || ""}
- **Database:** ${blueprint.techStack?.database || ""}
- **Cloud & Infra:** ${blueprint.techStack?.cloud || ""}
- **Observability:** ${blueprint.techStack?.monitoring || ""}

## 4. Database Architecture & Schemas
${arch.databaseDesign?.dataFlow || ""}

## 5. Security & Authorization
- **Authentication:** ${arch.securityConsiderations?.authentication || arch.authentication || "JWT"}
- **Input Validation:** ${arch.securityConsiderations?.inputValidation || "Zod schemas"}
- **SQL Injection Prevention:** ${arch.securityConsiderations?.sqlInjection || "Parameterized queries"}

## 6. Scalability & Resilience
- **Horizontal Scaling:** ${arch.scalabilityConsiderations?.horizontalScaling || "Containerized pods"}
- **Caching Policies:** ${arch.scalabilityConsiderations?.caching || "Redis cache"}
`;

    const blob = new Blob([spec], { type: "text/markdown;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `architecture_spec_${(blueprint.title || "project").toLowerCase().replace(/[^a-z0-9]/g, "_")}.md`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast("Architecture specification downloaded successfully!", "success");
  };

  // Copy Mermaid Architecture Diagram
  const handleCopyMermaid = () => {
    if (!blueprint?.architecture) return;
    const arch = blueprint.architecture;
    const fe = blueprint.techStack?.frontend?.split(" ")[0] || "Frontend";
    const be = blueprint.techStack?.backend?.split("/")[0]?.trim() || "BackendAPI";
    const db = blueprint.techStack?.database?.split(" ")[0] || "Database";
    const cache = arch.caching?.includes("Redis") ? "RedisCache" : "LocalCache";

    const mermaid = `flowchart TD
  Client["Client User / Browser"] -->|"HTTP/HTTPS"| Gateway["API Gateway / Router"]
  Gateway -->|"Auth Middleware (JWT)"| Security["Security & Rate Limiter"]
  Security -->|"Validated Requests"| Backend["${be} Application Server"]
  Backend <-->|"Low-Latency Queries (TTL)"| Cache["${cache}"]
  Backend <-->|"Parameterized Queries / Pool"| DB[("Primary ${db} Instance")]
  Backend -->|"Telemetry Exporters"| Monitoring["Observability & Logs"]
  classDef primary fill:#4f46e5,stroke:#3730a3,stroke-width:2px,color:#fff;
  classDef store fill:#059669,stroke:#047857,stroke-width:2px,color:#fff;
  classDef client fill:#0f172a,stroke:#334155,stroke-width:2px,color:#fff;
  class Gateway,Backend primary;
  class DB,Cache store;
  class Client client;`;

    handleCopyText(mermaid, "arch-mermaid");
    showToast("Mermaid architecture diagram copied to clipboard!", "success");
  };

  const handleDownloadSkeleton = () => {
    if (!blueprint) return;
    const title = blueprint.title || "Project_Setup";
    const safeTitle = title.replace(/\s+/g, "_");
    
    let shellScript = `#!/bin/bash
# Auto-generated project scaffold script by BuggedBrain Project OS
# Project: ${title}

echo "🚀 Starting repository scaffolding for: ${title}..."
mkdir -p src/config src/controllers src/models src/routes src/middleware tests public

echo "📦 Initializing package.json..."
cat << 'EOF' > package.json
{
  "name": "${safeTitle.toLowerCase()}",
  "version": "1.0.0",
  "description": "Scaffold project for ${title}",
  "main": "src/app.js",
  "scripts": {
    "start": "node src/app.js",
    "dev": "nodemon src/app.js",
    "test": "jest"
  },
  "dependencies": {
    "express": "^4.19.2",
    "dotenv": "^16.4.5",
    "cors": "^2.8.5"
  },
  "devDependencies": {
    "nodemon": "^3.1.0",
    "jest": "^29.7.0"
  }
}
EOF

echo "📝 Creating README.md..."
cat << 'EOF' > README.md
# ${title}

Auto-generated scaffold by BuggedBrain Placement OS.

## Getting Started
1. Run \`npm install\`
2. Configure environment variables in \`.env\`
3. Start the application with \`npm run dev\`
EOF

echo "⚡ Creating entrypoint src/app.js..."
cat << 'EOF' > src/app.js
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', timestamp: new Date() });
});

app.listen(PORT, () => {
  console.log(\`🚀 Server running on port \${PORT}\`);
});
EOF

echo "🛠️ Creating config files..."
touch .env
echo "PORT=5000" > .env
echo "DATABASE_URL=" >> .env

echo "✅ Project scaffolded successfully! Open directory in VS Code to begin writing code."
`;

    const blob = new Blob([shellScript], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `scaffold_${safeTitle.toLowerCase()}.sh`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const handleSimulateWalkthrough = (phaseIdx: number, phaseTitle: string) => {
    setSimulatingPhaseIdx(phaseIdx);
    setLiveLogs([]);
    
    const logs = [
      `[SYSTEM] Initializing build verification for: ${phaseTitle}...`,
      `[COMPILER] Parsing code modules and configurations...`,
      `[LINTER] Running static code analysis checks...`,
      `[LINTER] Clean compile: 0 errors, 1 warning (deprecation notice)`,
      `[DATABASE] Testing connection to remote postgres cluster...`,
      `[DATABASE] Migrations lookup: Schema compatibility confirmed.`,
      `[TEST] Running automated unit tests...`,
      `[TEST] PASS: tests/health.test.ts (12ms)`,
      `[TEST] PASS: tests/integration.test.ts (48ms)`,
      `[SECURITY] Scanning for vulnerable dependencies...`,
      `[SECURITY] Audit: No high or critical CVEs found.`,
      `[SYSTEM] Scaffolding verification completed successfully! ✓`
    ];

    let currentIdx = 0;
    const interval = setInterval(() => {
      if (currentIdx < logs.length) {
        setLiveLogs(prev => [...prev, logs[currentIdx]]);
        currentIdx++;
      } else {
        clearInterval(interval);
      }
    }, 600);
  };

  // Tone and Length segmented content generator for Resume bullets and LinkedIn posts
  const getSegmentedContent = (type: "resume" | "linkedin", tone: string, length: string, bp: any): string => {
    if (!bp) return "";
    const title = bp.title || "Production Full-Stack Application";
    const fe = bp.techStack?.frontend || "React & TypeScript";
    const be = bp.techStack?.backend || "Node.js & Express";
    const db = bp.techStack?.database || "PostgreSQL";
    const cloud = bp.techStack?.cloud || "Docker & AWS";
    const problem = bp.problem ? bp.problem.replace(/\.$/, "") : "complex operational workflows";
    const solution = bp.solution ? bp.solution.replace(/\.$/, "") : "modular full-stack architecture";
    const score = bp.recruiterScore || 92;

    if (type === "resume") {
      if (length === "Short") {
        switch (tone) {
          case "Technical":
            return `Implemented ${title} leveraging ${fe}, ${be}, and ${db} with indexed query execution.`;
          case "Impact-oriented":
            return `Built ${title} utilizing ${fe} and ${be}, resolving ${problem} with zero data loss.`;
          case "Achievement-focused":
            return `Delivered ${title} using ${fe} and ${be}, earning a ${score}% placement evaluation score.`;
          case "Concise":
            return `Engineered ${title} using ${fe} and ${be} to address ${problem}.`;
          case "Professional":
          default:
            return `Developed ${title} with ${fe} and ${be}, delivering reliable workflows for ${problem}.`;
        }
      } else if (length === "Medium") {
        switch (tone) {
          case "Technical":
            return `Architected full-stack system ${title} using ${fe}, ${be}, and ${db}; built RESTful endpoints, connection pooling, and input validation schemas.`;
          case "Impact-oriented":
            return `Engineered ${title} with ${fe} and ${be} to address ${problem}; automated manual operations and improved processing reliability.`;
          case "Achievement-focused":
            return `Spearheaded development of ${title} with ${fe} and ${be}, achieving a ${score}% recruiter appeal rating and full unit test coverage.`;
          case "Concise":
            return `Engineered ${title} with ${fe} and ${be}; implemented structured data models and RESTful endpoints for ${problem}.`;
          case "Professional":
          default:
            return `Designed and built full-stack platform ${title} utilizing ${fe}, ${be}, and ${db}, implementing authenticated APIs and resilient data pipelines.`;
        }
      } else {
        switch (tone) {
          case "Technical":
            return `Architected scalable, modular platform ${title} employing ${fe}, ${be}, and ${db}; designed normalized schema migrations, established connection pooling with Redis caching, and implemented JWT authentication middleware.`;
          case "Impact-oriented":
            return `Engineered and deployed production-grade ${title} leveraging ${fe}, ${be}, and ${db} to solve ${problem}; implemented data sanitization, structured error logging, and continuous integration workflows.`;
          case "Achievement-focused":
            return `Spearheaded end-to-end delivery of high-appeal (${score}% placement index) application ${title} using ${fe}, ${be}, and ${cloud}; authored 17-section documentation, automated CI/CD pipelines, and comprehensive integration tests.`;
          case "Concise":
            return `Designed, built, and tested ${title} using ${fe}, ${be}, and ${db}; implemented authenticated endpoints, resilient error boundaries, and containerized deployment automation.`;
          case "Professional":
          default:
            return `Led end-to-end design and implementation of ${title} using ${fe}, ${be}, and ${db}; delivered responsive client interfaces, secured backend APIs, and configured automated Docker deployment pipelines.`;
        }
      }
    } else {
      if (length === "Short") {
        switch (tone) {
          case "Technical":
            return `Shipped ${title} 🚀 Built with ${fe}, ${be}, and ${db}. Focused on clean schema design and low-latency API routes.\n\n#SoftwareEngineering #WebDev #${targetRole.replace(/\s+/g, "")}`;
          case "Impact-oriented":
            return `Excited to launch ${title} 💡 An engineering solution targeting ${problem}.\n\n#SoftwareEngineering #Impact #TechCareers`;
          case "Achievement-focused":
            return `Proud to announce completion of ${title}! 🏆 Evaluated at a ${score}% recruiter appeal index on BuggedBrain Placement OS.\n\n#PlacementPrep #Milestone #SoftwareDeveloper`;
          case "Concise":
            return `Excited to share my latest build: ${title} — built with ${fe} and ${be} to address ${problem}.\n\n#FullStack #Tech`;
          case "Professional":
          default:
            return `Excited to share my latest project: ${title} 🚀 Built using ${fe}, ${be}, and ${db} to streamline ${problem}.\n\n#SoftwareEngineering #WebDevelopment #${targetRole.replace(/\s+/g, "")}`;
        }
      } else if (length === "Medium") {
        switch (tone) {
          case "Technical":
            return `🚀 Excited to break down the technical architecture of my latest build: **${title}**!\n\n🛠️ Core Architecture:\n• Frontend: ${fe}\n• Backend API: ${be}\n• Database Layer: ${db}\n• Deployment: ${cloud}\n\nEngineered modular REST services, connection pooling, and strict schema validation.\n\n#SystemDesign #FullStack #BackendEngineering #${targetCompany}`;
          case "Impact-oriented":
            return `💡 Solving real problems with engineering: Excited to unveil **${title}**!\n\n${problem}.\n\nBy building with ${fe} and ${be}, this project delivers an automated, fault-tolerant workflow that saves hours of manual processing.\n\n#EngineeringImpact #ProblemSolving #${targetRole.replace(/\s+/g, "")}`;
          case "Achievement-focused":
            return `🎯 Placement Prep Milestone: Successfully compiled and deployed **${title}**!\n\nScored ${score}% on technical evaluation criteria for ${targetCompany} candidate profiles. Key achievements include comprehensive 17-section developer documentation and automated test suites.\n\n#CampusPlacements #EngineeringStudent #${targetRole.replace(/\s+/g, "")}`;
          case "Concise":
            return `🚀 Project Spotlight: **${title}**\n\nBuilt with ${fe}, ${be}, and ${db} to solve ${problem}.\n\nFeatures modular architecture, secure API endpoints, and containerized Docker setup.\n\n#FullStack #SoftwareEngineering`;
          case "Professional":
          default:
            return `🚀 Excited to share what I've been building: **${title}**!\n\n${solution}.\n\n🛠️ Tech Stack:\n• Frontend: ${fe}\n• Backend: ${be}\n• Database: ${db}\n• Cloud: ${cloud}\n\nKey takeaways: Designed modular architectures, established reliable database schemas, and focused on clean API design.\n\n#FullStack #SoftwareEngineering #${targetCompany} #PlacementPrep`;
        }
      } else {
        return `💡 Engineering Deep Dive: Building **${title}**\n\nWhen tackling ${problem}, I wanted to construct a system that mirrors production standards rather than a tutorial project.\n\n🏗️ Key Architectural Decisions:\n• Frontend Architecture: ${fe} for responsive state management and accessible UI workflows\n• Backend & APIs: ${be} handling authenticated request pipelines and business logic\n• Data Layer: ${db} with indexed schema definitions and parameterized queries\n• Infrastructure: ${cloud} with CI/CD automation and containerized builds\n\n📈 Impact & Takeaways:\nEngineered clean error boundaries, comprehensive 17-section README documentation, and realistic test fixtures. Ready to apply these patterns in high-scale production environments.\n\nFeedback and code reviews are welcome!\n\n#SoftwareEngineering #SystemDesign #${targetRole.replace(/\s+/g, "")} #DeveloperCommunity`;
      }
    }
  };

  // User Stats state
  const [workspaceStats, setWorkspaceStats] = useState(() => {
    return {
      atsScore: 0,
      resumeText: "No resume uploaded yet.",
      hasResume: false
    };
  });

  useEffect(() => {
    const syncStats = () => {
      let ats = 0;
      let resumeText = "";
      if (typeof window !== "undefined") {
        const savedSnapshots = localStorage.getItem(getScopedKey("resume_os_snapshots", userId));
        if (savedSnapshots) {
          try {
            const list = JSON.parse(savedSnapshots);
            if (list.length > 0) {
              const latest = list[list.length - 1];
              ats = latest.atsScore || 0;
              resumeText = latest.rawText || "";
            }
          } catch {}
        } else {
          ats = Number(localStorage.getItem(getScopedKey("ats_score", userId)) || "0");
          resumeText = localStorage.getItem(getScopedKey("last_analyzed_resume_text", userId)) || "";
        }
      }
      setWorkspaceStats({
        atsScore: ats,
        resumeText: resumeText || "No resume uploaded yet.",
        hasResume: !!resumeText
      });
    };

    // Run once on userId load
    syncStats();

    window.addEventListener("active_resume_updated", syncStats);
    return () => {
      window.removeEventListener("active_resume_updated", syncStats);
    };
  }, [userId]);

  // Track auth state & load initial data
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setUserId(user.id);
        loadSavedProjects(user.id);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const uId = session?.user?.id || null;
      setUserId(uId);
      if (uId) loadSavedProjects(uId);
    });

    loadCompaniesList();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const loadCompaniesList = async () => {
    setLoadingCompanies(true);
    try {
      const dbCompanies = await getProjectCompanies();
      if (dbCompanies.length > 0) {
        setCompanies(dbCompanies);
      } else {
        // Local fallback seeds if database table is empty
        const fallbackSeeds = [
          { name: "Google", priority_skills: ["Go", "C++", "Python", "Distributed Systems"], focus: "Scale & Algorithm Performance", description: "Massive scaling and algorithms" },
          { name: "Microsoft", priority_skills: ["C#", "Azure", "TypeScript", "SQL Server"], focus: "Enterprise Scaling", description: "Cloud integrations and enterprise productivity" },
          { name: "Amazon", priority_skills: ["Java", "AWS", "DynamoDB", "Messaging Queues"], focus: "Operational Resiliency", description: "Customer transaction scaling" },
          { name: "Meta", priority_skills: ["React", "Go", "GraphQL", "Caching"], focus: "Web Scale Sync", description: "Social graph latency reduction" },
          { name: "Netflix", priority_skills: ["Java", "AWS", "Cassandra", "Spring Cloud"], focus: "Fault Tolerance", description: "High-throughput microservices" },
          { name: "Uber", priority_skills: ["Go", "Kafka", "Cassandra", "PostgreSQL"], focus: "Real-Time Telemetry", description: "Geofencing dispatch and telemetry routing" }
        ];
        setCompanies(fallbackSeeds);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCompanies(false);
    }
  };

  const loadSavedProjects = async (uid: string) => {
    try {
      const list = await getStudentProjects(uid);
      setSavedProjects(list);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Compile Dynamic Blueprint (Gemini with Local Compiler Fallback)
  const handleGenerateProject = async (overrideTheme?: string, overrideDiff?: "All" | "Beginner" | "Intermediate" | "Advanced") => {
    const activeTheme = overrideTheme || interestArea;
    const activeDiff = overrideDiff || projectDifficulty;
    if (overrideTheme) setInterestArea(overrideTheme);
    if (overrideDiff) setProjectDifficulty(overrideDiff);
    setGenerating(true);
    try {
      const apiKey = typeof window !== "undefined" ? localStorage.getItem(getScopedKey("gemini_api_key", userId)) || "" : "";
      const generationDifficulty = projectDifficulty === "All" ? "Advanced" : projectDifficulty;
      
      let finalBlueprint;
      // ALWAYS call the backend API first to enforce server-side quota checks
      const res = await fetch("/api/placement/projects/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { "x-gemini-api-key": apiKey } : {})
        },
        body: JSON.stringify({
          targetRole,
          targetCompany,
          difficulty: generationDifficulty,
          interestArea,
          resumeText: workspaceStats.resumeText
        })
      });
      const result = await res.json();
      
      if (!res.ok || result.success === false) {
        if (result.message?.toLowerCase().includes("limit reached") || result.message?.toLowerCase().includes("upgrade to")) {
          setShowUpgradeModal(true);
          setGenerating(false);
          return;
        }
      }
      
      if (res.ok && result.success) {
        finalBlueprint = result.data;
        import("@/components/RemainingUsageBadge").then(({ triggerBadgeRefresh }) => triggerBadgeRefresh());
      }

      if (!finalBlueprint) {
        // Premium Local Compiler Fallback
        finalBlueprint = compileLocalBlueprint(targetRole, targetCompany, generationDifficulty, interestArea, workspaceStats.resumeText);
      }

      setBlueprint(finalBlueprint);

      // Save to Supabase if logged in
      if (userId) {
        const studentProj = {
          title: finalBlueprint.title,
          role: targetRole,
          company: targetCompany,
          difficulty: generationDifficulty,
          interest_area: interestArea || "General scalability",
          blueprint: finalBlueprint,
          readiness_checklist: {
            planning: true,
            development: false,
            testing: false,
            deployment: false,
            documentation: false
          }
        };
        await saveStudentProject(userId, studentProj);
        loadSavedProjects(userId);
      }

      showToast(`Placement Project Blueprint successfully compiled: ${finalBlueprint.title}`, "success");
      setActiveSubTab("blueprint");
    } catch (e) {
      console.error(e);
      showToast("Failed to generate project blueprint. Please check your network connection.", "error");
    } finally {
      setGenerating(false);
    }
  };

  // Dynamic Recommendation Reasoning for Curated Project Selection
  const getRecommendationInsights = (projectTitle: string) => {
    if (!projectTitle) return null;
    
    // Find project details from suggestions
    const allProj = Object.values(ROLE_PROJECT_SUGGESTIONS).flat();
    const proj = allProj.find(p => p.title === projectTitle);
    if (!proj) return null;

    const resumeLower = (workspaceStats.resumeText || "").toLowerCase();
    
    // Skill comparisons
    const presentSkills = proj.tech.filter(t => resumeLower.includes(t.toLowerCase()));
    const missingSkills = proj.tech.filter(t => !resumeLower.includes(t.toLowerCase()));

    // WEIGHTED PORTFOLIO MATCH STRENGTH CALCULATION
    let matchScore = 60; // baseline
    if (presentSkills.length > 0) matchScore += 15; // overlap benefits
    if (missingSkills.length > 0) matchScore += 10; // learning value gap-filling
    if (proj.difficulty === "Advanced" && (resumeLower.includes("distributed") || resumeLower.includes("concurrency") || resumeLower.includes("caching"))) {
      matchScore += 10; // matches candidate experience complexity
    }
    if (proj.difficulty === "Intermediate" && (resumeLower.includes("database") || resumeLower.includes("api"))) {
      matchScore += 10; // matches intermediate core skillset
    }
    if (resumeLower.includes("docker") || resumeLower.includes("aws") || resumeLower.includes("kubernetes")) {
      matchScore += 5; // cloud deployment baseline matching
    }
    const strength = Math.min(98, Math.max(35, matchScore));

    // Dynamic reasoning description
    let whyRecommended = "";
    if (presentSkills.length > 0 && missingSkills.length > 0) {
      whyRecommended = `Your resume already demonstrates proficiency in ${presentSkills.slice(0, 2).join(" and ")}. This project introduces ${missingSkills.slice(0, 3).join(", ")} which are currently absent from your profile. Completing this project significantly improves your ${targetRole} engineering depth while avoiding duplicate portfolio work.`;
    } else if (missingSkills.length > 0) {
      whyRecommended = `This project is highly recommended because it introduces crucial technologies like ${missingSkills.slice(0, 3).join(", ")} that are completely missing from your resume. Completing it will help plug critical ATS keyword gaps and align your profile with standard ${targetRole} hiring expectations.`;
    } else {
      whyRecommended = `This project aligns with your active stack of ${presentSkills.slice(0, 3).join(", ")}. It focuses on scaling, transaction isolation, and containerized deployment pipelines, converting standard tutorial skills into recruiter-aligned portfolio proofs.`;
    }

    // CATEGORIZED UNLOCKED SKILLS
    const unlockedSkills: Record<string, string[]> = {
      "Programming": [],
      "Backend": [],
      "Frontend/UI": [],
      "Authentication": [],
      "Infrastructure": [],
      "Engineering Concepts": [],
      "Soft Skills": ["System Documentation", "Technical Tradeoffs", "Debugging"]
    };

    // Distribute technologies into categories
    proj.tech.forEach(tech => {
      const t = tech.toLowerCase();
      if (t.includes("javascript") || t.includes("typescript") || t.includes("python") || t.includes("go") || t.includes("rust") || t.includes("java") || t.includes("c++")) {
        unlockedSkills["Programming"].push(tech);
      } else if (t.includes("react") || t.includes("next.js") || t.includes("html") || t.includes("css") || t.includes("tailwind") || t.includes("vue") || t.includes("canvas")) {
        unlockedSkills["Frontend/UI"] = unlockedSkills["Frontend/UI"] || [];
        unlockedSkills["Frontend/UI"].push(tech);
      } else if (t.includes("express") || t.includes("flask") || t.includes("fastapi") || t.includes("graphql") || t.includes("rest") || t.includes("sql") || t.includes("sqlite") || t.includes("postgres") || t.includes("mongodb") || t.includes("prisma")) {
        unlockedSkills["Backend"].push(tech);
      } else if (t.includes("jwt") || t.includes("auth") || t.includes("oauth") || t.includes("session") || t.includes("rbac")) {
        unlockedSkills["Authentication"].push(tech);
      } else if (t.includes("docker") || t.includes("kubernetes") || t.includes("aws") || t.includes("lambda") || t.includes("redis") || t.includes("kafka") || t.includes("rabbitmq") || t.includes("nginx")) {
        unlockedSkills["Infrastructure"].push(tech);
      } else {
        unlockedSkills["Engineering Concepts"].push(tech);
      }
    });

    // Populate default placeholders in categories if empty
    if (unlockedSkills["Programming"].length === 0) unlockedSkills["Programming"].push("TypeScript / JS");
    if (unlockedSkills["Backend"].length === 0 && (targetRole.includes("Backend") || targetRole.includes("Full Stack"))) {
      unlockedSkills["Backend"].push("REST API design");
    }
    if (proj.difficulty === "Advanced") {
      unlockedSkills["Engineering Concepts"].push("Horizontal Scaling", "System Observability");
      unlockedSkills["Soft Skills"].push("Testing Suites (Jest)");
    } else if (proj.difficulty === "Intermediate") {
      unlockedSkills["Engineering Concepts"].push("Asynchronous Control");
      unlockedSkills["Soft Skills"].push("API Schema Validation");
    } else {
      unlockedSkills["Engineering Concepts"].push("CRUD Fundamentals");
      unlockedSkills["Soft Skills"].push("Code Structuring");
    }

    // TARGET INTERVIEW ROUNDS DYNAMIC DETERMINATION
    let targetRounds = ["Core Programming", "Basic System Walkthrough", "HR Suitability"];
    const isGoogle = targetCompany.toLowerCase().includes("google");
    const isDeloitte = targetCompany.toLowerCase().includes("deloitte");
    const isAmazon = targetCompany.toLowerCase().includes("amazon");

    if (isGoogle) {
      targetRounds = proj.difficulty === "Advanced" 
        ? ["Coding & DSA Round", "Systems Design Round", "API & Protocol Design", "Hiring Committee Review"]
        : ["Coding & DSA Round", "Project Explanation Round", "Web Performance Standards", "Googlyness Round"];
    } else if (isDeloitte) {
      targetRounds = ["Resume Technical Audit", "SQL Queries Discussion", "Project Implementation Walkthrough", "HR Round"];
    } else if (isAmazon) {
      targetRounds = ["Coding & Data Structures", "Systems Architecture Round", "Leadership Principles STAR Round", "Bar Raiser Review"];
    } else {
      // General customized round fallback
      targetRounds = proj.difficulty === "Advanced"
        ? ["System Design Round", "High-Concurrency Tech Interview", "Project Architecture discussion", "Manager Round"]
        : proj.difficulty === "Intermediate"
        ? ["Technical Core round", "Database & Indexing Deep Dive", "Project Walkthrough", "HR Round"]
        : ["Technical Basics round", "Resume Projects Review", "HR Culture Round"];
    }

    // REASONED COMPANIES VALUING THIS STACK
    let targetCompanies = "Google, Meta, Amazon, Microsoft";
    const title = proj.title.toLowerCase();
    
    if (title.includes("trading") || title.includes("finance") || title.includes("stock") || title.includes("crypto") || title.includes("ledger") || title.includes("billing") || title.includes("checkout")) {
      targetCompanies = "Stripe, Goldman Sachs, JPMC, Morgan Stanley, Bloomberg, PayPal";
    } else if (title.includes("chat") || title.includes("collaboration") || title.includes("spreadsheet") || title.includes("whiteboard") || title.includes("kanban") || title.includes("ide") || title.includes("whiteboard")) {
      targetCompanies = "Slack, Discord, Microsoft, Zoom, Google, Atlassian";
    } else if (title.includes("movie") || title.includes("stream") || title.includes("audio") || title.includes("video") || title.includes("recommendation") || title.includes("clone")) {
      targetCompanies = "Netflix, Amazon Prime, Disney+, Spotify, YouTube, ByteDance";
    } else if (title.includes("flash sale") || title.includes("checkout") || title.includes("ecommerce") || title.includes("delivery") || title.includes("auction") || title.includes("delivery")) {
      targetCompanies = "Amazon, Instacart, Walmart, eBay, Shopify, Uber";
    } else if (title.includes("docker") || title.includes("kubernetes") || title.includes("cloud") || title.includes("vpc") || title.includes("telemetry") || title.includes("log") || title.includes("traffic") || title.includes("monitor") || title.includes("crawler")) {
      targetCompanies = "AWS, Google Cloud, Microsoft Azure, Prometheus, Datadog, Cloudflare";
    } else {
      // General matching based on role
      if (targetRole.includes("Frontend") || targetRole.includes("Full Stack")) {
        targetCompanies = "Meta, Stripe, Vercel, Airbnb, Slack, Uber";
      } else if (targetRole.includes("Data") || targetRole.includes("ML") || targetRole.includes("Scientist")) {
        targetCompanies = "OpenAI, Google DeepMind, Snowflake, Databricks, Tesla, Meta";
      } else if (targetRole.includes("DevOps") || targetRole.includes("Cloud")) {
        targetCompanies = "AWS, HashiCorp, Red Hat, DigitalOcean, Google Cloud, Azure";
      }
    }

    return {
      strength,
      whyRecommended,
      missingSkills,
      presentSkills,
      unlockedSkills,
      targetCompanies,
      targetRounds
    };
  };

  // Gap Diagnostics Score Calculations
  const getGapAnalysis = () => {
    const skillsRequired = companies.find(c => c.name === targetCompany)?.priority_skills || ["SQL", "Python"];
    const candidateSkills = workspaceStats.resumeText.toLowerCase();

    const strong = skillsRequired.filter(s => candidateSkills.includes(s.toLowerCase()));
    const missing = skillsRequired.filter(s => !candidateSkills.includes(s.toLowerCase()));

    // Scores (Calculated dynamically)
    const baseRatio = skillsRequired.length > 0 ? strong.length / skillsRequired.length : 0.5;
    const strengthScore = Math.round(50 + baseRatio * 45);
    const innovationScore = projectDifficulty === "Beginner" ? 55 : projectDifficulty === "Intermediate" ? 75 : 92;
    const techDepthScore = Math.round(40 + baseRatio * 50);
    const deploymentScore = projectDifficulty === "Beginner" ? 40 : projectDifficulty === "Intermediate" ? 70 : 95;
    const recruiterMatchScore = Math.round((strengthScore + techDepthScore + innovationScore) / 3);

    return {
      scores: [
        { label: "Project Strength", val: strengthScore, desc: "Alignment with targets", color: "text-blue-600" },
        { label: "Innovation Score", val: innovationScore, desc: "Novelty & complexity level", color: "text-amber-600" },
        { label: "Technical Depth", val: techDepthScore, desc: "Middleware and logic density", color: "text-indigo-600" },
        { label: "Deployment score", val: deploymentScore, desc: "Cloud & pipeline integration", color: "text-emerald-600" },
        { label: "Recruiter Match", val: recruiterMatchScore, desc: "Overall target suitability", color: "text-purple-600" }
      ],
      missing,
      gaps: [
        { type: "Missing Technologies", title: "Target Cloud Deployment", desc: "No AWS/Azure keywords detected in your projects resume sections. Goldman Sachs / Amazon require serverless deploy exposure." },
        { type: "Missing Complexity", title: "Concurrency & Middleware", desc: "Your resume lacks messaging queues (Kafka/RabbitMQ) or caching blocks (Redis). Adding these raises recruiter hits by 2.5x." }
      ]
    };
  };

  const gapDiagnostics = getGapAnalysis();

  // Copilot logic
  const handleCopilotSend = async (customPrompt?: string) => {
    const query = (customPrompt || copilotInput).trim();
    if (!query) return;

    setCopilotInput("");
    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user" as const,
      content: query
    };

    const updatedMsgs = [...copilotMessages, userMsg];
    setCopilotMessages(updatedMsgs);
    setCopilotLoading(true);

    try {
      const apiKey = typeof window !== "undefined" ? localStorage.getItem(getScopedKey("gemini_api_key", userId)) || "" : "";
      const res = await fetch("/api/placement/copilot", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-gemini-api-key": apiKey
        },
        body: JSON.stringify({
          message: `Placement Project OS inquiry: ${query}`,
          history: updatedMsgs.slice(-6).map(m => ({ role: m.role, content: m.content })),
          context: {
            targetRole,
            targetCompany,
            techStack: blueprint ? Object.values(blueprint.techStack).join(", ") : "Not generated yet",
            atsScore: workspaceStats.atsScore
          }
        })
      });

      const result = await res.json();
      if (!res.ok) throw new Error();

      setCopilotMessages([
        ...updatedMsgs,
        {
          id: `copilot-${Date.now()}`,
          role: "copilot" as const,
          content: result.data.reply
        }
      ]);
    } catch {
      // Intelligent offline response fallback
      const q = query.toLowerCase();
      let reply = "";

      if (q.includes("sharding") || q.includes("database")) {
        reply = `### Database Scaling Tradeoffs:\n- **Vertical Scaling**: Easiest, but hits hardware limits fast.\n- **Horizontal Sharding**: Divides rows across multiple node pools by sharding key (e.g. hash of user_id).\n- **Redis Caching**: Mitigates 80% of read spikes without sharding overheads.`;
      } else if (q.includes("ibm") || q.includes("recruiter")) {
        reply = `### Recruiter Diagnostics:\n- **Stands Out**: 12-layer architecture with Docker container configurations.\n- **Weak Spot**: Lack of real-world latency benchmarking logs. Add a paragraph detailing EXPLAIN ANALYZE SQL query tuning.`;
      } else {
        reply = `To prepare for **${targetCompany}** SDE interviews, review the generated 20+ questions list in the **Interview Station** tab. It outlines expectations for trade-offs and common design pitfalls.`;
      }

      setCopilotMessages([
        ...updatedMsgs,
        {
          id: `copilot-${Date.now()}`,
          role: "copilot" as const,
          content: reply
        }
      ]);
    } finally {
      setCopilotLoading(false);
    }
  };

  // Filter suggestions by selected difficulty level
  const allSuggestions = (ROLE_PROJECT_SUGGESTIONS[targetRole] || ROLE_PROJECT_SUGGESTIONS["Full Stack Developer"]);
  const suggestions = projectDifficulty === "All"
    ? allSuggestions
    : allSuggestions.filter(proj => proj.difficulty === projectDifficulty);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start relative pb-20">
      
      {/* LEFT SECTION (Interactive Tabs Workspace) */}
      <div className="lg:col-span-8 space-y-8">
        
        {/* Page title and description */}
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-50 text-amber-600 rounded-full text-[10px] font-black uppercase tracking-widest border border-amber-100">
            <Compass className="w-3.5 h-3.5" />
            AI Project Intel OS
          </div>
          <h1 className="text-4xl md:text-5xl font-black text-slate-900 tracking-tighter leading-tight font-display">
            Project Advisor OS
          </h1>
          <p className="text-slate-500 font-medium text-base">
            Upgrade your developer resume portfolios. Discover recruiter-aligned projects, compile detailed system architectures, track daily roadmaps, and practice mock interview questions.
          </p>
        </div>

        {/* Workspace Navigation Subtabs */}
        <div className="flex flex-wrap border-b border-slate-200 bg-white p-2 rounded-2xl shadow-sm gap-1">
          {[
            { id: "discovery", label: "Discovery Engine", icon: <Compass className="w-4 h-4" /> },
            { id: "blueprint", label: "Project Blueprint", icon: <FileText className="w-4 h-4" /> },
            { id: "gap", label: "Gap Diagnostics", icon: <AlertTriangle className="w-4 h-4" /> },
            { id: "architecture", label: "Architecture Studio", icon: <Server className="w-4 h-4" /> },
            { id: "roadmap", label: "Roadmap & Timelines", icon: <Calendar className="w-4 h-4" /> },
            { id: "documentation", label: "README & Exporter", icon: <Download className="w-4 h-4" /> },
            { id: "interview", label: "Interview Station", icon: <Bot className="w-4 h-4" /> }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => {
                if (tab.id !== "discovery" && !blueprint) {
                  showToast("Please compile or select a project blueprint first!", "warning");
                  return;
                }
                setActiveSubTab(tab.id);
              }}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer border border-transparent",
                activeSubTab === tab.id
                  ? "bg-slate-900 text-white shadow-md border-slate-900"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-50"
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Content Box */}
        <div className="bg-white rounded-[2.5rem] p-6 md:p-10 border border-slate-200/60 shadow-sm min-h-[520px]">
          
          <AiLoader loading={generating} />
          
          {/* 1. DISCOVERY ENGINE */}
          {activeSubTab === "discovery" && !generating && (
            <div className="space-y-8 animate-fade-in">
              <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-100 pb-4">
                <div className="flex flex-col">
                  <h2 className="text-xl font-black text-slate-900 font-display">Recruiter-Aligned Project Channels</h2>
                  <div className="mt-1">
                    <RemainingUsageBadge featureName="project_generation" />
                  </div>
                </div>
                <div className="flex gap-2">
                  <span className="text-xs font-bold text-slate-400">Targeting:</span>
                  <span className="text-xs font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">{targetRole}</span>
                </div>
              </div>

              {/* Dynamic Filters Form */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50/50 p-6 border border-slate-150 rounded-3xl">
                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Target Path Role</label>
                  <select
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  >
                    {["Full Stack Developer", "Frontend Engineer", "Backend Engineer", "Data Scientist", "ML Engineer", "Cloud Engineer", "DevOps Engineer", "Cyber Security Engineer", "Business Analyst", "Data Analyst"].map(role => (
                      <option key={role} value={role}>{role}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Project Difficulty Level</label>
                  <select
                    value={projectDifficulty}
                    onChange={(e) => setProjectDifficulty(e.target.value as any)}
                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  >
                    <option value="All">All Levels</option>
                    {["Beginner", "Intermediate", "Advanced"].map(diff => (
                      <option key={diff} value={diff}>{diff} Complexity</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Suggestions Cards list (6 ideas matching selection) */}
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">Hiring-Aligned Project Blueprint Suggestions</h3>
                  <span className="text-[10px] text-slate-400 font-bold">
                    Showing: {suggestions.length} of {allSuggestions.length} ideas
                    {projectDifficulty !== "All" && <span className="text-blue-500 ml-1">({projectDifficulty} only)</span>}
                  </span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {suggestions.map((proj, idx) => (
                    <div key={idx} className="border border-slate-200/85 hover:border-blue-400 p-6 rounded-3xl space-y-4 bg-slate-50/20 transition-all flex flex-col justify-between group shadow-sm hover:shadow-md">
                      <div className="space-y-2">
                        <div className="flex justify-between items-center gap-2">
                          <strong className="text-sm font-black text-slate-900 group-hover:text-blue-600 transition-colors leading-tight">{proj.title}</strong>
                          <span className={cn(
                            "text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded shrink-0 border",
                            proj.difficulty === "Beginner" ? "bg-emerald-50 text-emerald-600 border-emerald-100" :
                            proj.difficulty === "Intermediate" ? "bg-blue-50 text-blue-600 border-blue-100" :
                            "bg-indigo-50 text-indigo-600 border-indigo-100"
                          )}>
                            {proj.difficulty}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium leading-relaxed line-clamp-3">{proj.summary}</p>
                      </div>

                      <div className="flex justify-between items-center text-[10px] pt-4 border-t border-slate-100 mt-2">
                        <span className="font-bold text-slate-400">Stack: {proj.tech.join(", ")}</span>
                        <button
                          onClick={() => {
                            setInterestArea(proj.title);
                            setProjectDifficulty(proj.difficulty);
                            showToast(`Configuring build for "${proj.title}"...`, "info");
                            handleGenerateProject(proj.title, proj.difficulty);
                          }}
                          className="text-xs font-black text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          Configure Build
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {suggestions.length === 0 && (
                  <div className="col-span-2 p-8 text-center space-y-2 border border-dashed border-slate-200 rounded-3xl bg-slate-50/30">
                    <AlertTriangle className="w-5 h-5 text-slate-400 mx-auto" />
                    <p className="text-xs font-bold text-slate-500">
                      No projects match the selected filters. Try changing the difficulty level or target role.
                    </p>
                  </div>
                )}
              </div>

              {/* Dynamic Recommendation Insights */}
              {interestArea && (() => {
                const insights = getRecommendationInsights(interestArea);
                if (!insights) return null;
                return (
                  <div className="p-6 bg-indigo-50/50 border border-indigo-100/70 rounded-3xl space-y-4 animate-fade-in">
                    <div className="flex items-center justify-between gap-3 flex-wrap border-b border-indigo-100/40 pb-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-5 h-5 text-indigo-600" />
                        <h4 className="text-sm font-black text-slate-800 uppercase tracking-wider">Engineering Mentor Recommendation Insights</h4>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                        <span>Portfolio Match Strength:</span>
                        <span className="text-xs font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">{insights.strength}%</span>
                      </div>
                    </div>
                    
                    <p className="text-xs font-semibold text-slate-655 leading-relaxed">
                      {insights.whyRecommended}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                      <div className="p-3.5 bg-white rounded-2xl border border-slate-150 space-y-2">
                        <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block border-b pb-1">Unlocked Skills by Domain</strong>
                        <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                          {Object.entries(insights.unlockedSkills || {}).map(([category, list]) => {
                            if (!list || list.length === 0) return null;
                            return (
                              <div key={category} className="space-y-0.5">
                                <span className="text-[8px] font-black text-indigo-650 uppercase tracking-widest block">{category}</span>
                                <div className="flex flex-wrap gap-1">
                                  {list.map((s, idx) => (
                                    <span key={idx} className="text-[9px] font-semibold text-slate-655 bg-slate-50 border border-slate-150 px-1.5 py-0.5 rounded">
                                      {s}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="p-3.5 bg-white rounded-2xl border border-slate-150 space-y-1.5">
                        <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block border-b pb-1">Target Interview Rounds</strong>
                        <ul className="space-y-1 mt-1">
                          {insights.targetRounds.map((r, i) => (
                            <li key={i} className="text-[10px] font-bold text-slate-600 flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="p-3.5 bg-white rounded-2xl border border-slate-150 space-y-1.5">
                        <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block border-b pb-1">Companies Valuing This Stack</strong>
                        <p className="text-[10px] font-semibold text-slate-500 leading-relaxed mt-1.5">
                          {insights.targetCompanies}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Main Generate Form Callout */}
              <div className="p-6 bg-slate-900 text-white rounded-3xl flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-blue-500/10 via-transparent to-indigo-500/10 animate-pulse" />
                <div className="space-y-1.5 z-10">
                  <h4 className="text-base font-black font-display flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-yellow-300 animate-bounce" />
                    <span>Run AI Blueprint Compiler</span>
                  </h4>
                  <p className="text-xs text-slate-400 font-semibold max-w-md">
                    Custom-build the selected project theme ({interestArea || "General scaling"}) targeting {targetCompany} standards.
                  </p>
                </div>
                <button
                  disabled={generating}
                  onClick={() => handleGenerateProject()}
                  className="px-6 py-4 bg-white text-slate-900 hover:bg-blue-50 text-xs font-black uppercase tracking-widest rounded-2xl transition-all shadow-lg shrink-0 z-10"
                >
                  {generating ? "Compiling Blueprint..." : "Configure Build & Compile"}
                </button>
              </div>
            </div>
          )}

          {/* 2. PROJECT BLUEPRINT */}
          {activeSubTab === "blueprint" && !generating && (
            <div ref={configuredBuildRef} className="space-y-8 animate-fade-in scroll-mt-24">
              <div className="flex justify-between items-start flex-wrap gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Active Project Blueprint</span>
                  <h3 className="text-2xl font-black text-slate-900 font-display">{blueprint?.title}</h3>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-indigo-750 bg-indigo-50 border border-indigo-150 px-2.5 py-1 rounded-xl">Recruiter Appeal: {blueprint?.recruiterScore}%</span>
                  <span className="text-[10px] font-black text-emerald-750 bg-emerald-50 border border-emerald-150 px-2.5 py-1 rounded-xl">ATS Index: {blueprint?.resumeScore}%</span>
                </div>
              </div>

              {/* Recruiter Reasoning Layer */}
              {blueprint?.recruiterReasoning && (
                <div className="p-6 bg-indigo-50/30 border border-indigo-100 rounded-3xl space-y-4">
                  <h4 className="text-xs font-black text-indigo-850 uppercase tracking-wider flex items-center gap-2">
                    <Award className="w-4.5 h-4.5 text-indigo-600" />
                    <span>Hiring Manager Alignment Reasoning</span>
                  </h4>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs leading-relaxed">
                    <div className="space-y-1">
                      <strong className="text-slate-400 font-bold uppercase tracking-widest text-[9px] block">Why This Project?</strong>
                      <p className="text-slate-700 font-semibold">{blueprint.recruiterReasoning.whyThisProject}</p>
                    </div>
                    <div className="space-y-1">
                      <strong className="text-slate-400 font-bold uppercase tracking-widest text-[9px] block">Why {targetCompany} Values It?</strong>
                      <p className="text-slate-700 font-semibold">{blueprint.recruiterReasoning.whyCompanyValuesIt}</p>
                    </div>
                    <div className="space-y-1">
                      <strong className="text-slate-400 font-bold uppercase tracking-widest text-[9px] block">hiring signals demonstrated</strong>
                      <p className="text-slate-700 font-semibold">{blueprint.recruiterReasoning.hiringSignals}</p>
                    </div>
                    <div className="space-y-1">
                      <strong className="text-slate-400 font-bold uppercase tracking-widest text-[9px] block">Core Interview Topics Covered</strong>
                      <p className="text-slate-700 font-semibold">{blueprint.recruiterReasoning.interviewTopics}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Executive Summary & Problem statement */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs leading-normal">
                <div className="space-y-2">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Executive Summary</strong>
                  <p className="text-slate-600 font-semibold leading-relaxed">{blueprint?.executiveSummary || blueprint?.problem}</p>
                </div>
                <div className="space-y-2">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Real-World Problem Statement</strong>
                  <p className="text-slate-600 font-semibold leading-relaxed">{blueprint?.problem}</p>
                </div>
              </div>

              {/* Requirements & Target Scope */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                <div className="space-y-3">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Functional Requirements</strong>
                  <ul className="space-y-2">
                    {(blueprint?.functionalRequirements || blueprint?.features || []).map((req: string, idx: number) => (
                      <li key={idx} className="flex gap-2 text-xs text-slate-600 font-semibold">
                        <span className="text-blue-500 font-bold">•</span>
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Non-Functional Requirements</strong>
                  <ul className="space-y-2">
                    {(blueprint?.nonFunctionalRequirements || [
                      "99.9% API availability validation checks",
                      "Sub-second data load latency metrics",
                      "ACID compliance for database inventory locks",
                      "Secure JWT session rotation triggers"
                    ]).map((req: string, idx: number) => (
                      <li key={idx} className="flex gap-2 text-xs text-slate-600 font-semibold">
                        <span className="text-indigo-500 font-bold">•</span>
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* 3. GAP DIAGNOSTICS */}
          {activeSubTab === "gap" && (
            <div className="space-y-8 animate-fade-in">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-xl font-black text-slate-900 font-display">Resume & Portfolio Gaps Analytics</h2>
                <p className="text-xs text-slate-500 font-semibold mt-1">
                  We audit your current resume text against **{targetCompany}** requirements for **{targetRole}** targets.
                </p>
              </div>

              {/* Dynamic Scores row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
                {gapDiagnostics.scores.map((score, idx) => (
                  <div key={idx} className="bg-slate-50 border border-slate-200 p-4 rounded-2xl text-center space-y-2 shadow-sm">
                    <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block leading-tight">{score.label}</span>
                    <strong className={cn("text-2xl font-black block", score.color)}>{score.val}%</strong>
                    <span className="text-[9px] text-slate-400 font-bold block">{score.desc}</span>
                  </div>
                ))}
              </div>

              {/* Missing skills check */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                <div className="space-y-3">
                  <h4 className="text-xs font-black text-rose-700 uppercase tracking-widest flex items-center gap-1.5 animate-pulse">
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>Vulnerable Missing Technologies</span>
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {gapDiagnostics.missing.map((s, idx) => (
                      <span key={idx} className="px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-100 rounded-xl text-xs font-bold">
                        {s}
                      </span>
                    ))}
                    {gapDiagnostics.missing.length === 0 && (
                      <span className="text-xs text-emerald-600 font-black">All target company priority skills detected!</span>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest flex items-center gap-2">
                    <Award className="w-4.5 h-4.5 text-blue-500" />
                    <span>Project Completeness Actions</span>
                  </h4>
                  <div className="space-y-3">
                    {gapDiagnostics.gaps.map((gap, idx) => (
                      <div key={idx} className="p-3 bg-slate-50 border border-slate-150 rounded-xl text-xs leading-normal">
                        <strong className="text-slate-800 font-black uppercase tracking-wider text-[9px] block mb-1">{gap.type}: {gap.title}</strong>
                        <p className="text-slate-500 font-semibold">{gap.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
          {/* 4. ARCHITECTURE STUDIO */}
          {activeSubTab === "architecture" && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex justify-between items-start flex-wrap gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1">
                  <h2 className="text-xl font-black text-slate-900 font-display">System Architecture Studio</h2>
                  <p className="text-xs text-slate-500 font-semibold">
                    Interactive System Design &amp; Production Architecture Blueprint for Technical Interviews and Placement Submissions.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {blueprint?.architecture && (
                    <>
                      <button
                        onClick={handleExportArchSpec}
                        className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-250 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Download className="w-3.5 h-3.5 text-blue-600" />
                        <span>Export Spec (.md)</span>
                      </button>
                      <button
                        onClick={handleCopyMermaid}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        {copiedKey === "arch-mermaid" ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Mermaid</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                
                {/* Inner tab choices */}
                <div className="flex flex-wrap gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200">
                  {[
                    { id: "overview", label: "Overview" },
                    { id: "flow", label: "Arch Flow" },
                    { id: "components", label: "Components" },
                    { id: "schema", label: "DB Design" },
                    { id: "apis", label: "API Design" },
                    { id: "folders", label: "Structure" },
                    { id: "deployment", label: "Deployment" },
                    { id: "security", label: "Security" },
                    { id: "scaling", label: "Scaling" },
                    { id: "techJustification", label: "Tech Choices" }
                  ].map(stab => (
                    <button
                      key={stab.id}
                      onClick={() => setActiveArchTab(stab.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                        activeArchTab === stab.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                      )}
                    >
                      {stab.label}
                    </button>
                  ))}
                </div>
                </div>
              </div>


            {!blueprint ? (
              <div className="p-12 text-center bg-slate-50 border border-dashed border-slate-250 rounded-3xl space-y-4">
                <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto border border-blue-100">
                  <Server className="w-7 h-7" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="text-base font-black text-slate-900">No Active Architecture Blueprint</h3>
                  <p className="text-xs text-slate-500 font-semibold leading-relaxed">
                    Select or configure a project in Discover Engine and click &quot;Configure Build&quot; to generate an end-to-end distributed system architecture, DB schema, and API specification.
                  </p>
                </div>
                <button
                  onClick={() => setActiveSubTab("discover")}
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-blue-700 transition-all shadow-md cursor-pointer"
                >
                  Go to Discover Engine
                </button>
              </div>
            ) : (
              <>

              {/* Overview */}
              {activeArchTab === "overview" && (
                <div className="space-y-4 text-xs leading-relaxed">
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-3xl space-y-2">
                    <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">System Overview</strong>
                    <p className="text-slate-700 font-semibold">{blueprint?.architecture?.systemOverview || blueprint?.executiveSummary || blueprint?.problem}</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                      <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Problem Statement</strong>
                      <p className="text-slate-600 font-medium">{blueprint?.problem}</p>
                    </div>
                    <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                      <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Architecture Solution</strong>
                      <p className="text-slate-600 font-medium">{blueprint?.solution}</p>
                    </div>
                  </div>
                  <div className="p-5 bg-indigo-50/30 border border-indigo-100 rounded-3xl space-y-2">
                    <strong className="text-[10px] font-black text-indigo-800 uppercase tracking-widest block">High-Level Architecture</strong>
                    <p className="text-slate-700 font-semibold">{blueprint?.architecture?.highLevel}</p>
                  </div>
                </div>
              )}

              {/* Architecture Flow */}
              {activeArchTab === "flow" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-relaxed">
                  <div className="p-5 bg-slate-950 text-emerald-400 rounded-3xl font-mono text-[10px] border border-slate-900 leading-normal whitespace-pre-wrap">
                    <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-3">End-to-End Architecture Flow</strong>
                    {(blueprint.architecture.architectureFlow || "Frontend -> API Gateway -> Backend Services -> Database -> Cache -> Storage -> Cloud -> Monitoring").split("\\n").map((line: string, idx: number) => (
                      <p key={idx} className={cn("py-0.5", line.includes("**") ? "text-emerald-300 font-bold" : "text-emerald-400/80")}>{line.replace(/\*\*/g, "")}</p>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                      <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">API Flow</strong>
                      <p className="text-slate-600 font-semibold">{blueprint.architecture.apiFlow}</p>
                    </div>
                    <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                      <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Authentication Flow</strong>
                      <p className="text-slate-600 font-semibold">{blueprint.architecture.authentication}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Major Components */}
              {activeArchTab === "components" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-normal">
                  {blueprint.architecture.majorComponents ? (
                    <div className="space-y-4">
                      {blueprint.architecture.majorComponents.map((comp: any, idx: number) => (
                        <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 hover:border-blue-300 transition-colors space-y-3">
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-black text-[10px]">{idx + 1}</span>
                              <strong className="text-sm font-black text-slate-900">{comp.name}</strong>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(comp.technologies || []).map((t: string, tIdx: number) => (
                                <span key={tIdx} className="text-[8px] font-black text-indigo-600 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">{t}</span>
                              ))}
                            </div>
                          </div>
                          <p className="text-slate-600 font-semibold">{comp.purpose}</p>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block mb-1">Responsibilities</strong>
                              <ul className="space-y-0.5">
                                {(comp.responsibilities || []).map((r: string, rIdx: number) => (
                                  <li key={rIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-blue-500">•</span>{r}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-emerald-700 uppercase tracking-widest block mb-1">Inputs</strong>
                              <ul className="space-y-0.5">
                                {(comp.inputs || []).map((i: string, iIdx: number) => (
                                  <li key={iIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-emerald-500">→</span>{i}</li>
                                ))}
                              </ul>
                              <strong className="text-[8px] font-black text-amber-700 uppercase tracking-widest block mb-1 mt-2">Outputs</strong>
                              <ul className="space-y-0.5">
                                {(comp.outputs || []).map((o: string, oIdx: number) => (
                                  <li key={oIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-amber-500">←</span>{o}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-purple-700 uppercase tracking-widest block mb-1">Communicates With</strong>
                              <ul className="space-y-0.5">
                                {(comp.communicatesWith || []).map((c: string, cIdx: number) => (
                                  <li key={cIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-purple-500">↔</span>{c}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {[
                        { label: "High Level Architecture Flow", val: blueprint.architecture.highLevel },
                        { label: "Frontend Architecture & Tech", val: blueprint.architecture.frontend },
                        { label: "Backend Core & Controllers", val: blueprint.architecture.backend },
                        { label: "Cloud Infrastructure Setup", val: blueprint.architecture.cloudDeployment },
                        { label: "CI/CD Deployment Pipelines", val: blueprint.architecture.cicd },
                        { label: "Monitoring Exporters & Metrics", val: blueprint.architecture.monitoring }
                      ].map((layer, idx) => (
                        <div key={idx} className="p-4 border border-slate-155 rounded-2xl bg-slate-50/30 hover:bg-slate-50 transition-colors">
                          <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">{layer.label}</strong>
                          <p className="text-slate-600 font-semibold">{layer.val}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Database Design */}
              {activeArchTab === "schema" && (
                <div className="space-y-6">
                  {/* DBML Schema */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                    <div className="md:col-span-5 space-y-3">
                      <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Entity Relationship Diagram (DBML)</strong>
                      <pre className="bg-slate-950 text-indigo-300 p-4 rounded-2xl font-mono text-[10px] overflow-x-auto border border-slate-900 leading-normal">
                        {blueprint?.databaseSchema}
                      </pre>
                    </div>
                    <div className="md:col-span-7 space-y-3">
                      <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Data Flow Description</strong>
                      <div className="p-5 bg-slate-50 border border-slate-200 rounded-3xl text-xs leading-relaxed">
                        <p className="text-slate-600 font-semibold">{blueprint?.architecture?.databaseDesign?.dataFlow || `To fulfill ${targetCompany} SDE standards, the relational schema enforces foreign key validations and compound indexes.`}</p>
                      </div>
                    </div>
                  </div>

                  {/* Detailed Table Schemas */}
                  {blueprint?.architecture?.databaseDesign?.tables && (
                    <div className="space-y-4">
                      <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Table Schema Details</strong>
                      {blueprint.architecture.databaseDesign.tables.map((table: any, idx: number) => (
                        <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 space-y-3">
                          <div className="flex items-center gap-2">
                            <span className="text-[8px] font-black text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded uppercase tracking-widest">TABLE</span>
                            <strong className="text-sm font-black text-slate-900 font-mono">{table.name}</strong>
                          </div>
                          <p className="text-xs text-slate-500 font-semibold">{table.purpose}</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block mb-1.5">Columns</strong>
                              <div className="space-y-1 font-mono text-[10px]">
                                {(table.columns || []).map((col: string, cIdx: number) => (
                                  <div key={cIdx} className="text-slate-600 py-0.5 border-b border-slate-100 last:border-0">{col}</div>
                                ))}
                              </div>
                            </div>
                            <div className="space-y-3">
                              <div className="p-3 bg-white border border-slate-150 rounded-xl">
                                <strong className="text-[8px] font-black text-blue-600 uppercase tracking-widest block mb-1">Relationships</strong>
                                {(table.relationships || []).map((r: string, rIdx: number) => (
                                  <div key={rIdx} className="text-slate-600 font-semibold py-0.5">{r}</div>
                                ))}
                              </div>
                              <div className="p-3 bg-white border border-slate-150 rounded-xl">
                                <strong className="text-[8px] font-black text-emerald-600 uppercase tracking-widest block mb-1">Indexes</strong>
                                {(table.indexes || []).filter((i: string) => i).map((index: string, iIdx: number) => (
                                  <div key={iIdx} className="text-slate-600 font-mono text-[9px] py-0.5">{index}</div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* API Design */}
              {activeArchTab === "apis" && (
                <div className="space-y-4">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">API Endpoint Specifications</strong>
                  {blueprint?.architecture?.apiDesign ? (
                    <div className="space-y-4">
                      {blueprint.architecture.apiDesign.map((api: any, idx: number) => (
                        <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 hover:border-blue-300 transition-colors space-y-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={cn(
                              "text-[8px] font-black px-2 py-0.5 rounded uppercase tracking-widest border",
                              api.method === "GET" ? "bg-emerald-50 text-emerald-600 border-emerald-100" :
                              api.method === "POST" ? "bg-blue-50 text-blue-600 border-blue-100" :
                              api.method === "PUT" ? "bg-amber-50 text-amber-600 border-amber-100" :
                              "bg-red-50 text-red-600 border-red-100"
                            )}>{api.method}</span>
                            <strong className="text-xs font-black text-slate-900 font-mono">{api.endpoint}</strong>
                          </div>
                          <p className="text-xs text-slate-500 font-semibold">{api.purpose}</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-blue-600 uppercase tracking-widest block mb-1">Request Payload</strong>
                              <code className="text-[10px] text-slate-600 font-mono block">{api.requestPayload}</code>
                            </div>
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-emerald-600 uppercase tracking-widest block mb-1">Response Structure</strong>
                              <code className="text-[10px] text-slate-600 font-mono block">{api.responseStructure}</code>
                            </div>
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-indigo-600 uppercase tracking-widest block mb-1">Authentication</strong>
                              <span className="text-slate-600 font-semibold">{api.authentication}</span>
                            </div>
                            <div className="p-3 bg-white border border-slate-150 rounded-xl">
                              <strong className="text-[8px] font-black text-rose-600 uppercase tracking-widest block mb-1">Error Handling</strong>
                              <span className="text-slate-600 font-semibold">{api.errorHandling}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {(blueprint?.apiStructure || []).map((api: string, idx: number) => (
                        <div key={idx} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl font-mono text-[10px] text-slate-750 flex flex-col justify-between h-20 shadow-sm hover:border-blue-300 transition-colors">
                          <span className="text-[8px] font-black text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded self-start">ROUTE {idx + 1}</span>
                          <span className="truncate block mt-2 font-bold">{api}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Folder Structure */}
              {activeArchTab === "folders" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-relaxed">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Production Project Structure</strong>
                  <pre className="bg-slate-950 text-emerald-400 p-6 rounded-3xl font-mono text-[10px] overflow-x-auto border border-slate-900 leading-normal whitespace-pre-wrap">
                    {blueprint.architecture.folderStructure || `├── client/          # Frontend dashboard code\n├── server/          # Backend REST API server\n├── docker/          # Container configuration files\n└── README.md        # This file`}
                  </pre>
                </div>
              )}

              {/* Deployment Overview */}
              {activeArchTab === "deployment" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-relaxed">
                  {blueprint.architecture.deploymentOverview ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {[
                          { label: "Frontend Deployment", val: blueprint.architecture.deploymentOverview.frontend, icon: "🖥️" },
                          { label: "Backend Deployment", val: blueprint.architecture.deploymentOverview.backend, icon: "⚙️" },
                          { label: "Database Hosting", val: blueprint.architecture.deploymentOverview.database, icon: "🗄️" },
                          { label: "Monitoring Setup", val: blueprint.architecture.deploymentOverview.monitoring, icon: "📊" }
                        ].map((item, idx) => (
                          <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 space-y-2">
                            <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">{item.icon} {item.label}</strong>
                            <p className="text-slate-700 font-semibold">{item.val}</p>
                          </div>
                        ))}
                      </div>
                      <div className="p-5 bg-slate-950 text-amber-300 rounded-3xl font-mono text-[10px] border border-slate-900 leading-normal whitespace-pre-wrap">
                        <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-2">Environment Variables Template</strong>
                        {blueprint.architecture.deploymentOverview.envVars}
                      </div>
                      <div className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 space-y-2">
                        <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">CI/CD Pipeline Configuration</strong>
                        <div className="text-slate-700 font-semibold whitespace-pre-wrap">{blueprint.architecture.deploymentOverview.cicd}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                        <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Cloud Deployment</strong>
                        <p className="text-slate-600 font-semibold">{blueprint.architecture.cloudDeployment}</p>
                      </div>
                      <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                        <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">CI/CD Pipeline</strong>
                        <p className="text-slate-600 font-semibold">{blueprint.architecture.cicd}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Security Considerations */}
              {activeArchTab === "security" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-relaxed">
                  {blueprint.architecture.securityConsiderations ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {Object.entries(blueprint.architecture.securityConsiderations).map(([key, val]: [string, any], idx: number) => (
                        <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 space-y-2 hover:border-rose-200 transition-colors">
                          <strong className="text-[10px] font-black text-rose-700 uppercase tracking-widest block">
                            {key.replace(/([A-Z])/g, " $1").trim()}
                          </strong>
                          <p className="text-slate-700 font-semibold">{val}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-5 bg-slate-55 border border-slate-200 rounded-3xl space-y-2">
                        <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Authentication Rules</strong>
                        <p className="text-slate-700 font-semibold">{blueprint.architecture.authentication}</p>
                      </div>
                      <div className="p-5 bg-slate-55 border border-slate-200 rounded-3xl space-y-2">
                        <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Security Safeguards</strong>
                        <p className="text-slate-700 font-semibold">{blueprint.architecture.security}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Scalability Considerations */}
              {activeArchTab === "scaling" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-relaxed">
                  {blueprint.architecture.scalabilityConsiderations ? (
                    <div className="space-y-4">
                      {Object.entries(blueprint.architecture.scalabilityConsiderations).map(([key, val]: [string, any], idx: number) => (
                        <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 hover:border-indigo-200 transition-colors">
                          <strong className="text-[10px] font-black text-indigo-700 uppercase tracking-widest block">
                            {key.replace(/([A-Z])/g, " $1").trim()}
                          </strong>
                          <p className="text-slate-700 font-semibold">{val}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                          <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Caching Policies</strong>
                          <p className="text-slate-600 font-semibold">{blueprint.architecture.caching}</p>
                        </div>
                        <div className="p-4 border border-slate-150 rounded-2xl bg-slate-50/30">
                          <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Message Queue Layer</strong>
                          <p className="text-slate-600 font-semibold">{blueprint.architecture.messageQueue}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Technology Justification */}
              {activeArchTab === "techJustification" && blueprint?.architecture && (
                <div className="space-y-4 text-xs leading-relaxed">
                  <strong className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Technology Selection Justification</strong>
                  {blueprint.architecture.technologyJustification ? (
                    <div className="space-y-4">
                      {blueprint.architecture.technologyJustification.map((tech: any, idx: number) => (
                        <div key={idx} className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 space-y-3">
                          <div className="flex items-center gap-2">
                            <span className="text-[8px] font-black text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded uppercase tracking-widest">TECH {idx + 1}</span>
                            <strong className="text-sm font-black text-slate-900">{tech.technology}</strong>
                          </div>
                          <p className="text-slate-600 font-semibold">{tech.reason}</p>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div className="p-3 bg-emerald-50/50 border border-emerald-100 rounded-xl">
                              <strong className="text-[8px] font-black text-emerald-700 uppercase tracking-widest block mb-1">Advantages</strong>
                              <ul className="space-y-0.5">
                                {(tech.advantages || []).map((a: string, aIdx: number) => (
                                  <li key={aIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-emerald-500">✓</span>{a}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="p-3 bg-rose-50/50 border border-rose-100 rounded-xl">
                              <strong className="text-[8px] font-black text-rose-700 uppercase tracking-widest block mb-1">Limitations</strong>
                              <ul className="space-y-0.5">
                                {(tech.limitations || []).map((l: string, lIdx: number) => (
                                  <li key={lIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-rose-500">⚠</span>{l}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-xl">
                              <strong className="text-[8px] font-black text-blue-700 uppercase tracking-widest block mb-1">Alternatives Evaluated</strong>
                              <ul className="space-y-0.5">
                                {(tech.alternatives || []).map((alt: string, altIdx: number) => (
                                  <li key={altIdx} className="text-slate-600 font-semibold flex gap-1"><span className="text-blue-500">↔</span>{alt}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-500 font-semibold">Technology justification data will be available after generating a project blueprint.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
          )}

          {/* 5. ROADMAP TIMELINES */}
          {activeSubTab === "roadmap" && (
            <div className="space-y-6 animate-fade-in">
              <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-black text-slate-900 font-display">Engineering Development Tracker</h2>
                  <p className="text-xs text-slate-500 font-semibold mt-1">
                    Track your implementation progress across 12 sequential software engineering phases.
                  </p>
                </div>
                {blueprint?.roadmap && Array.isArray(blueprint.roadmap) && typeof blueprint.roadmap[0] === "object" && (
                  <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-xl">
                    <span className="text-[10px] font-black text-indigo-650 uppercase tracking-wider">Overall Progress:</span>
                    <span className="text-xs font-black text-indigo-700">{(() => {
                      let total = 0;
                      let done = 0;
                      blueprint.roadmap.forEach((p: any, pIdx: number) => {
                        const tasks = p.tasks || [];
                        total += tasks.length;
                        tasks.forEach((_: any, tIdx: number) => {
                          if (completedTasks[`${pIdx}-${tIdx}`]) done++;
                        });
                      });
                      return total > 0 ? Math.round((done / total) * 100) : 0;
                    })()}%</span>
                  </div>
                )}
              </div>

              {blueprint?.roadmap && (
                <div className="space-y-4">
                  {Array.isArray(blueprint.roadmap) && typeof blueprint.roadmap[0] === "object" ? (
                    // 12-Phase Structured Development Tracker
                    <div className="space-y-4">
                      {blueprint.roadmap.map((phase: any, pIdx: number) => {
                        const isExpanded = expandedPhase === pIdx;
                        const tasksList = phase.tasks || [];
                        const completedCount = tasksList.filter((_: any, tIdx: number) => completedTasks[`${pIdx}-${tIdx}`]).length;
                        const isPhaseDone = completedCount === tasksList.length && tasksList.length > 0;

                        return (
                          <div 
                            key={pIdx} 
                            className={cn(
                              "border rounded-[2rem] overflow-hidden transition-all duration-300",
                              isExpanded ? "border-indigo-200 bg-white shadow-md" : "border-slate-200 bg-slate-50/10 hover:border-slate-350"
                            )}
                          >
                            {/* Phase Accordion Header */}
                            <button
                              onClick={() => setExpandedPhase(isExpanded ? null : pIdx)}
                              className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer focus:outline-none"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className={cn(
                                  "w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-black tracking-wider shrink-0 border",
                                  isPhaseDone 
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-600" 
                                    : isExpanded 
                                    ? "bg-indigo-50 border-indigo-200 text-indigo-650"
                                    : "bg-slate-50 border-slate-200 text-slate-500"
                                )}>
                                  {isPhaseDone ? "✓" : pIdx + 1}
                                </span>
                                <div className="truncate">
                                  <strong className="text-sm font-black text-slate-800 leading-tight block">{phase.title}</strong>
                                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block mt-0.5">
                                    {completedCount} of {tasksList.length} tasks completed
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className={cn(
                                  "text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded border hidden sm:inline-block",
                                  isPhaseDone ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-blue-50 text-blue-650 border-blue-100"
                                )}>
                                  {isPhaseDone ? "COMPLETED" : "IN PROGRESS"}
                                </span>
                                <span className="text-slate-400 font-black text-xs">
                                  {isExpanded ? "▲" : "▼"}
                                </span>
                              </div>
                            </button>

                            {/* Phase Accordion Content */}
                            {isExpanded && (
                              <div className="px-6 pb-6 border-t border-slate-100 pt-5 space-y-5 animate-slide-down">
                                {/* Tasks Checklist */}
                                <div className="space-y-3">
                                  <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Implementation Tasks Checklist</strong>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {tasksList.map((task: string, tIdx: number) => {
                                      const isChecked = !!completedTasks[`${pIdx}-${tIdx}`];
                                      return (
                                        <label 
                                          key={tIdx} 
                                          className={cn(
                                            "p-3 rounded-xl border flex items-start gap-3 cursor-pointer select-none transition-all text-xs font-semibold leading-normal",
                                            isChecked 
                                              ? "bg-emerald-50/30 border-emerald-100 text-emerald-800" 
                                              : "bg-white border-slate-150 text-slate-650 hover:bg-slate-50/50"
                                          )}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={(e) => {
                                              setCompletedTasks(prev => ({
                                                ...prev,
                                                [`${pIdx}-${tIdx}`]: e.target.checked
                                              }));
                                            }}
                                            className="w-4 h-4 rounded border-slate-300 text-indigo-650 focus:ring-indigo-500 mt-0.5 cursor-pointer"
                                          />
                                          <span>{task}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Walkthrough Logs Simulator */}
                                <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl space-y-3">
                                  <div className="flex justify-between items-center flex-wrap gap-2">
                                    <strong className="text-[8px] font-black text-indigo-300 uppercase tracking-widest block">
                                      Phase Execution Walkthrough Verification
                                    </strong>
                                    {simulatingPhaseIdx !== pIdx ? (
                                      <button
                                        onClick={() => handleSimulateWalkthrough(pIdx, phase.title)}
                                        className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white border-none text-[9px] font-black uppercase tracking-widest rounded-lg flex items-center gap-1 cursor-pointer"
                                      >
                                        <Play className="w-2.5 h-2.5 fill-white text-white" />
                                        Run Verification Simulation
                                      </button>
                                    ) : (
                                      <span className="text-[9px] font-black text-indigo-400 uppercase tracking-widest animate-pulse">
                                        Simulating build...
                                      </span>
                                    )}
                                  </div>

                                  {simulatingPhaseIdx === pIdx && (
                                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-850 font-mono text-[10px] leading-relaxed text-slate-300 overflow-y-auto max-h-[140px] space-y-1 text-left">
                                      {liveLogs.map((log, lIdx) => (
                                        <div key={lIdx} className={cn(
                                          log.includes("PASS") || log.includes("successfully") ? "text-emerald-400" :
                                          log.includes("[SYSTEM]") ? "text-indigo-450" : "text-slate-300"
                                        )}>
                                          {log}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Metadata Grid */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50/50 p-4 border border-slate-150 rounded-2xl">
                                  <div className="space-y-1">
                                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Estimated Effort</span>
                                    <strong className="text-xs text-slate-700 font-bold">{phase.estimatedEffort || "Not specified"}</strong>
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Difficulty Complexity</span>
                                    <strong className="text-xs text-slate-700 font-bold uppercase tracking-wider">{phase.difficulty || "Medium"}</strong>
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Phase Dependencies</span>
                                    <strong className="text-xs text-slate-700 font-bold">{phase.dependencies || "None"}</strong>
                                  </div>
                                </div>

                                {/* Detailed Instructions & Recruiter View */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="p-4 border border-slate-150 rounded-2xl space-y-2">
                                    <strong className="text-[8px] font-black text-slate-400 uppercase tracking-widest block text-indigo-600">Best Practices & Guidelines</strong>
                                    <ul className="space-y-1 text-[11px] font-semibold text-slate-500">
                                      {Array.isArray(phase.bestPractices) 
                                        ? phase.bestPractices.map((bp: string, bpIdx: number) => (
                                            <li key={bpIdx} className="flex gap-1.5 items-start"><span className="text-indigo-500">•</span><span>{bp}</span></li>
                                          ))
                                        : <li>• Follow structured clean coding guidelines.</li>
                                      }
                                    </ul>
                                  </div>
                                  <div className="p-4 border border-slate-155 rounded-2xl bg-indigo-50/10 space-y-2">
                                    <strong className="text-[8px] font-black text-indigo-800 uppercase tracking-widest block">What Recruiters Expect to See</strong>
                                    <p className="text-[11px] font-semibold text-slate-500 leading-relaxed">
                                      {phase.recruiterExpectation}
                                    </p>
                                  </div>
                                </div>

                                {/* Copyable Resume Bullet point */}
                                {phase.resumeBullet && (
                                  <div className="p-4 bg-slate-900 rounded-2xl text-white space-y-2.5">
                                    <div className="flex justify-between items-center flex-wrap gap-2">
                                      <strong className="text-[8px] font-black text-indigo-300 uppercase tracking-widest block">Resume Bullet Point Unlocked</strong>
                                      <button
                                        onClick={() => handleCopyText(phase.resumeBullet, `bullet-${pIdx}`)}
                                        className="text-[9px] font-black text-indigo-400 hover:text-indigo-300 uppercase tracking-widest cursor-pointer"
                                      >
                                        {copiedKey === `bullet-${pIdx}` ? "Copied!" : "Copy Point"}
                                      </button>
                                    </div>
                                    <p className="text-[11px] font-mono text-slate-300 select-all leading-normal">
                                      "{phase.resumeBullet}"
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    // Legacy Format Fallback
                    <div className="relative border-l-2 border-slate-200 ml-4 pl-8 space-y-8 py-2">
                      {blueprint.roadmap.map((step: string, idx: number) => (
                        <div key={idx} className="relative group">
                          <span className="absolute -left-[41px] top-1.5 bg-slate-900 text-white rounded-full h-6 w-6 text-[10px] flex items-center justify-center font-black border-4 border-white shadow">
                            {idx + 1}
                          </span>
                          <div className="p-5 border border-slate-200 rounded-3xl bg-slate-50/20 hover:border-blue-300 hover:bg-white transition-all space-y-2">
                            <strong className="text-[10px] font-black text-blue-600 uppercase tracking-widest block">Implementation Phase {idx + 1}</strong>
                            <p className="text-xs text-slate-655 font-semibold leading-relaxed whitespace-pre-wrap">{step}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 6. README & EXPORTER */}
          {activeSubTab === "documentation" && (
            <div className="space-y-8 animate-fade-in">
              <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-100 pb-4">
                <h2 className="text-xl font-black text-slate-900 font-display">System Documentation Exporter</h2>

                {/* Inner tabs */}
                <div className="flex flex-wrap gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200">
                  {[
                    { id: "readme", label: "README.md" },
                    { id: "resume", label: "Resume Bullet" },
                    { id: "linkedin", label: "LinkedIn Post" }
                  ].map(d => (
                    <button
                      key={d.id}
                      onClick={() => setActiveDocTab(d.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                        activeDocTab === d.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Exporters codes and preview */}
              {!blueprint ? (
                <div className="p-12 text-center bg-slate-50 border border-dashed border-slate-250 rounded-3xl space-y-4">
                  <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto border border-indigo-100">
                    <FileText className="w-7 h-7" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="text-base font-black text-slate-900">No Documentation Generated</h3>
                    <p className="text-xs text-slate-500 font-semibold leading-relaxed">
                      Select or configure a project in Discover Engine and click "Configure Build" to generate production-ready 17-section README documentation, segmented resume bullets, and LinkedIn project spotlights.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveSubTab("discover")}
                    className="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-blue-700 transition-all shadow-md cursor-pointer"
                  >
                    Go to Discover Engine
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* README TAB */}
                  {activeDocTab === "readme" && (
                    <div className="space-y-4">
                      <div className="flex justify-between items-center bg-slate-50 p-4 border border-slate-150 rounded-2xl flex-wrap gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-1">View Mode:</span>
                          <div className="flex bg-white border border-slate-200 rounded-xl p-0.5 shadow-sm">
                            <button
                              onClick={() => setReadmeViewMode("preview")}
                              className={cn(
                                "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                                readmeViewMode === "preview" ? "bg-slate-900 text-white shadow-xs" : "text-slate-500 hover:text-slate-900"
                              )}
                            >
                              Formatted Preview
                            </button>
                            <button
                              onClick={() => setReadmeViewMode("raw")}
                              className={cn(
                                "px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                                readmeViewMode === "raw" ? "bg-slate-900 text-white shadow-xs" : "text-slate-500 hover:text-slate-900"
                              )}
                            >
                              Raw Markdown
                            </button>
                          </div>
                        </div>

                        <div className="flex gap-2 flex-wrap">
                          <button
                            onClick={handleDownloadSkeleton}
                            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-250 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <Download className="w-3.5 h-3.5 text-slate-500" />
                            <span>Scaffold Script</span>
                          </button>
                          <button
                            onClick={handleDownloadReadme}
                            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-blue-700 border border-blue-200 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <Download className="w-3.5 h-3.5 text-blue-600" />
                            <span>Download README.md</span>
                          </button>
                          <button
                            onClick={() => handleCopyText(blueprint.documentation?.readme || "", "readme-copy")}
                            className="px-3.5 py-2 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-blue-600 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            {copiedKey === "readme-copy" ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy Markdown</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {readmeViewMode === "preview" ? (
                        <div className="p-6 bg-white border border-slate-200 rounded-3xl space-y-3 text-left max-h-[550px] overflow-y-auto">
                          {(blueprint.documentation?.readme || "").split("\n").map((line: string, idx: number) => {
                            if (line.startsWith("# ")) {
                              return (
                                <h1 key={idx} className="text-xl font-black text-slate-900 border-b border-slate-200 pb-2 mt-4 mb-2 font-display">
                                  {line.replace(/^# /, "")}
                                </h1>
                              );
                            } else if (line.startsWith("## ")) {
                              return (
                                <h2 key={idx} className="text-sm font-black text-slate-900 border-b border-slate-100 pb-1 mt-4 mb-1.5 font-display flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                                  {line.replace(/^## /, "")}
                                </h2>
                              );
                            } else if (line.startsWith("### ")) {
                              return (
                                <h3 key={idx} className="text-xs font-black text-indigo-900 uppercase tracking-wider mt-3 mb-1">
                                  {line.replace(/^### /, "")}
                                </h3>
                              );
                            } else if (line.startsWith("```")) {
                              return (
                                <div key={idx} className="text-[10px] font-mono text-slate-400 bg-slate-900 px-3 py-1 rounded-t-lg">
                                  {line.slice(3) || "code"}
                                </div>
                              );
                            } else if (line.startsWith("- ") || line.startsWith("* ")) {
                              return (
                                <div key={idx} className="text-xs text-slate-650 font-medium ml-3 flex items-start gap-2 py-0.5">
                                  <span className="text-blue-500 font-bold">•</span>
                                  <span>{line.replace(/^[-*] /, "").replace(/\*\*(.*?)\*\*/g, "$1")}</span>
                                </div>
                              );
                            } else if (line.startsWith("|")) {
                              return (
                                <div key={idx} className="font-mono text-[10px] text-slate-650 bg-slate-50 px-2 py-1 border-x border-slate-200">
                                  {line}
                                </div>
                              );
                            } else if (line.trim() === "") {
                              return <div key={idx} className="h-1.5" />;
                            } else {
                              return (
                                <p key={idx} className="text-xs text-slate-650 font-medium leading-relaxed my-0.5">
                                  {line}
                                </p>
                              );
                            }
                          })}
                        </div>
                      ) : (
                        <pre className="bg-slate-950 text-slate-300 p-6 rounded-3xl font-mono text-[11px] overflow-y-auto max-h-[500px] border border-slate-900 leading-relaxed whitespace-pre-wrap select-all">
                          {blueprint.documentation?.readme}
                        </pre>
                      )}
                    </div>
                  )}

                  {/* RESUME & LINKEDIN SEGMENTATION TABS */}
                  {(activeDocTab === "resume" || activeDocTab === "linkedin") && (() => {
                    const currentSegmentedText = getSegmentedContent(activeDocTab, selectedTone, selectedLength, blueprint);
                    const isResume = activeDocTab === "resume";

                    return (
                      <div className="space-y-6">
                        {/* Header & Purpose Callout */}
                        <div className="p-5 bg-gradient-to-r from-indigo-50/50 via-white to-blue-50/50 border border-indigo-100 rounded-3xl space-y-1 text-left">
                          <strong className="text-[10px] font-black text-indigo-700 uppercase tracking-widest block">
                            {isResume ? "ATS Placement Resume Bullet Generator" : "LinkedIn Engineering Spotlight Post"}
                          </strong>
                          <p className="text-xs text-slate-600 font-semibold">
                            {isResume
                              ? "Generate factually grounded, ATS-optimized bullet points tailored to your target company and role. Choose your preferred tone and statement length below."
                              : "Generate a polished, professional LinkedIn post to showcase your technical architecture, design decisions, and system problem-solving to tech recruiters."}
                          </p>
                        </div>

                        {/* Tone & Length Controls */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Tone Selection */}
                          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-left">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">
                              Select Statement Tone
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(["Professional", "Technical", "Impact-oriented", "Achievement-focused", "Concise"] as const).map(tone => (
                                <button
                                  key={tone}
                                  onClick={() => setSelectedTone(tone)}
                                  className={cn(
                                    "px-3 py-1.5 rounded-xl text-[10px] font-black tracking-wide transition-all cursor-pointer border",
                                    selectedTone === tone
                                      ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                                      : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                                  )}
                                >
                                  {tone}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Length Selection */}
                          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-left">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">
                              Select Statement Length
                            </span>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(["Short", "Medium", "Detailed"] as const).map(len => (
                                <button
                                  key={len}
                                  onClick={() => setSelectedLength(len)}
                                  className={cn(
                                    "px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border text-center",
                                    selectedLength === len
                                      ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                      : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                                  )}
                                >
                                  {len}
                                  <span className="block text-[8px] font-normal opacity-80 mt-0.5">
                                    {len === "Short" ? "1-line" : len === "Medium" ? "Contextual" : "In-depth"}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Generated Output Card */}
                        <div className="p-6 bg-slate-900 text-white rounded-3xl border border-slate-800 space-y-4 text-left">
                          <div className="flex justify-between items-center flex-wrap gap-2 border-b border-slate-800 pb-3">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                Tone: {selectedTone}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                Length: {selectedLength}
                              </span>
                            </div>

                            <button
                              onClick={() => handleCopyText(currentSegmentedText, `seg-copy-${activeDocTab}`)}
                              className="px-3.5 py-1.5 bg-white text-slate-900 hover:bg-blue-50 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                            >
                              {copiedKey === `seg-copy-${activeDocTab}` ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Copied!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-slate-700" />
                                  <span>{isResume ? "Copy Resume Point" : "Copy LinkedIn Post"}</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="p-4 bg-slate-950 rounded-2xl border border-slate-850 font-mono text-xs leading-relaxed text-slate-200 select-all whitespace-pre-wrap">
                            {currentSegmentedText}
                          </div>

                          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>Factually grounded from active blueprint: zero hallucinated metrics or fabricated tech dependencies.</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* 7. INTERVIEW STATION (5-Level Progressive Engineering Mentor Q&A) */}
          {activeSubTab === "interview" && (() => {
            const hasLevels = blueprint?.interviewQuestions && (
              blueprint.interviewQuestions.level1 || 
              blueprint.interviewQuestions.level2 ||
              blueprint.interviewQuestions.level3 ||
              blueprint.interviewQuestions.level4 ||
              blueprint.interviewQuestions.level5
            );
            const hasSections = blueprint?.interviewQuestions && typeof blueprint.interviewQuestions === "object" && !Array.isArray(blueprint.interviewQuestions) && !hasLevels;
            
            // Resolve questions list for selected round/level
            let currentQuestions: any[] = [];
            const activeCategory = (activeQuestionCategory === "all" || !activeQuestionCategory.startsWith("level")) 
              ? "level1" 
              : activeQuestionCategory;
            
            if (hasLevels) {
              currentQuestions = blueprint.interviewQuestions[activeCategory] || [];
            } else if (hasSections) {
              const iq = blueprint.interviewQuestions;
              if (activeCategory === "level1") currentQuestions = iq.sectionA || [];
              else if (activeCategory === "level2") currentQuestions = [...(iq.sectionB || []), ...(iq.sectionF || [])];
              else if (activeCategory === "level3") currentQuestions = iq.sectionC || [];
              else if (activeCategory === "level4") currentQuestions = iq.sectionD || [];
              else if (activeCategory === "level5") currentQuestions = [...(iq.sectionE || []), ...(iq.sectionG || [])];
            } else {
              // Legacy Flat Array Fallback
              const questionsList = blueprint?.interviewQuestions || [];
              if (activeCategory === "level1") currentQuestions = questionsList.slice(0, 5);
              else if (activeCategory === "level2") currentQuestions = questionsList.slice(5, 10);
              else if (activeCategory === "level3") currentQuestions = questionsList.slice(10, 15);
              else if (activeCategory === "level4") currentQuestions = questionsList.slice(15, 20);
              else if (activeCategory === "level5") currentQuestions = questionsList.slice(20);
            }

            return (
              <div className="space-y-6 animate-fade-in text-left">
                <div className="border-b border-slate-100 pb-4 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                  <div>
                    <h2 className="text-xl font-black text-slate-900 font-display">Technical Mock Interview Station</h2>
                    <p className="text-xs text-slate-500 font-semibold mt-1">
                      Practice progressive mock interview rounds designed to simulate actual campus placement cycles.
                    </p>
                  </div>

                  {/* Level Selector */}
                  <div className="flex flex-wrap gap-1 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                    {[
                      { id: "level1", label: "L1: Project Explanation" },
                      { id: "level2", label: "L2: Tech Understanding" },
                      { id: "level3", label: "L3: Implementation" },
                      { id: "level4", label: "L4: Optimization" },
                      { id: "level5", label: "L5: Advanced System" }
                    ].map(tab => (
                      <button
                        key={tab.id}
                        onClick={() => setActiveQuestionCategory(tab.id)}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer",
                          activeCategory === tab.id ? "bg-white text-slate-950 shadow-sm border border-slate-200" : "text-slate-500 hover:text-slate-900"
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Questions Catalog */}
                <div className="space-y-6">
                  {currentQuestions.length > 0 ? (
                    currentQuestions.map((qa: any, idx: number) => {
                      return (
                        <div key={idx} className="border border-slate-200 p-6 rounded-[2rem] bg-white space-y-4 shadow-sm hover:border-indigo-300 transition-colors">
                          <div className="space-y-1">
                            <span className="text-[8px] font-black text-indigo-650 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded uppercase tracking-widest">
                              {activeCategory.toUpperCase()} - QUESTION #{idx + 1}
                            </span>
                            <h4 className="text-sm font-black text-slate-900 tracking-tight block mt-1">{qa.q}</h4>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs leading-normal">
                            {/* Answer, Concept & Code Blocks */}
                            <div className="lg:col-span-7 space-y-4 bg-slate-50/40 p-5 border border-slate-150 rounded-2xl">
                              <div className="space-y-1">
                                <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Ideal Model Answer</strong>
                                <p className="text-slate-700 font-semibold leading-relaxed">{qa.a}</p>
                              </div>
                              
                              {qa.concept && (
                                <div className="space-y-1 pt-2 border-t border-slate-150">
                                  <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Core Concept Definition</strong>
                                  <p className="text-slate-655 font-bold">{qa.concept}</p>
                                </div>
                              )}

                              {qa.explanation && (
                                <div className="space-y-1 pt-2 border-t border-slate-150">
                                  <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Technical Explanation</strong>
                                  <p className="text-slate-600 font-semibold leading-relaxed">{qa.explanation}</p>
                                </div>
                              )}

                              {qa.realExample && (
                                <div className="space-y-1 pt-2 border-t border-slate-150">
                                  <strong className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Real-World Code Context / Example</strong>
                                  <pre className="bg-slate-950 text-indigo-300 p-3 rounded-xl font-mono text-[10px] overflow-x-auto border border-slate-900 leading-normal whitespace-pre-wrap">
                                    {qa.realExample}
                                  </pre>
                                </div>
                              )}
                            </div>

                            {/* Evaluation and Common mistakes */}
                            <div className="lg:col-span-5 space-y-3">
                              {qa.mistakes && (
                                <div className="bg-rose-50/50 p-4 border border-rose-100 rounded-2xl">
                                  <strong className="text-[9px] font-black text-rose-800 uppercase tracking-widest block">Common Pitfalls to Avoid</strong>
                                  <p className="text-slate-600 font-semibold leading-normal mt-1">{qa.mistakes}</p>
                                </div>
                              )}
                              {qa.tips && (
                                <div className="bg-blue-50/40 p-4 border border-blue-100 rounded-2xl">
                                  <strong className="text-[9px] font-black text-blue-700 uppercase tracking-widest block">Interview Execution Tip</strong>
                                  <p className="text-slate-600 font-semibold leading-normal mt-1">{qa.tips}</p>
                                </div>
                              )}
                              {qa.productionPerspective && (
                                <div className="bg-amber-50/30 p-4 border border-amber-100 rounded-2xl">
                                  <strong className="text-[9px] font-black text-amber-800 uppercase tracking-widest block">Production Perspective</strong>
                                  <p className="text-slate-600 font-semibold leading-normal mt-1">{qa.productionPerspective}</p>
                                </div>
                              )}
                              {qa.followUps && qa.followUps.length > 0 && (
                                <div className="bg-indigo-50/20 p-4 border border-indigo-100/60 rounded-2xl">
                                  <strong className="text-[9px] font-black text-indigo-755 uppercase tracking-widest block">Follow-Up Probes</strong>
                                  <ul className="space-y-1 mt-1.5 text-slate-500 font-semibold">
                                    {qa.followUps.map((f: string, fIdx: number) => (
                                      <li key={fIdx} className="flex gap-1.5 items-start"><span className="text-indigo-500">•</span><span>{f}</span></li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-8 text-center border border-dashed border-slate-200 rounded-3xl text-slate-400 font-bold">
                      No questions available for this round. Compile a new project blueprint.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        </div>

      </div>

      {/* RIGHT COLUMN (Recruiter simulator, cost grids, commits logs, and meters) */}
      <div className="lg:col-span-4 space-y-8">
        
        {/* Readiness progress meter */}
        {blueprint?.readyMeter && (
          <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200/60 shadow-sm space-y-6">
            <h3 className="text-base font-black text-slate-900 font-display flex items-center gap-2">
              <Award className="w-5 h-5 text-indigo-500 shrink-0" />
              <span>Project Build Readiness Meter</span>
            </h3>

            <div className="space-y-4">
              {[
                { label: "Project Completion %", val: blueprint.readyMeter.completion, color: "bg-blue-500" },
                { label: "Portfolio Readiness %", val: blueprint.readyMeter.portfolio, color: "bg-indigo-500" },
                { label: "Interview Readiness %", val: blueprint.readyMeter.interview, color: "bg-purple-500" },
                { label: "Recruiter Readiness %", val: blueprint.readyMeter.recruiter, color: "bg-emerald-500" }
              ].map((meter, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs font-black uppercase tracking-wider text-slate-500">
                    <span>{meter.label}</span>
                    <span>{meter.val}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200">
                    <div className={cn("h-full rounded-full transition-all duration-500", meter.color)} style={{ width: `${meter.val}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Project Cost Estimator */}
        {blueprint?.costEstimator && (
          <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200/60 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-900 font-display flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-500 shrink-0" />
              <span>Cloud Project Cost Estimator</span>
            </h3>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-150 rounded-xl">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Compute Cost</span>
                <strong className="text-slate-800 font-black block mt-1">{blueprint.costEstimator.compute}</strong>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-150 rounded-xl">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Database Cost</span>
                <strong className="text-slate-800 font-black block mt-1">{blueprint.costEstimator.database}</strong>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-150 rounded-xl">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Cache Layer Cost</span>
                <strong className="text-slate-800 font-black block mt-1">{blueprint.costEstimator.cache}</strong>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-150 rounded-xl">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Storage Cost</span>
                <strong className="text-slate-800 font-black block mt-1">{blueprint.costEstimator.storage}</strong>
              </div>
            </div>
          </div>
        )}

        {/* Recruiter View Simulator */}
        {blueprint?.recruiterReasoning && (
          <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200/60 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-900 font-display flex items-center gap-2">
              <Eye className="w-5 h-5 text-indigo-500 shrink-0" />
              <span>Recruiter View Simulator</span>
            </h3>

            <div className="space-y-3 text-xs leading-normal">
              <div className="p-3.5 bg-emerald-50/50 border border-emerald-100 rounded-2xl">
                <strong className="text-[9px] font-black text-emerald-800 uppercase tracking-widest block">✓ WHAT STANDS OUT</strong>
                <p className="text-slate-600 font-semibold mt-1">Multi-tenant sharding and JWT rotation demonstrates production architectures.</p>
              </div>
              <div className="p-3.5 bg-rose-50/50 border border-rose-100 rounded-2xl">
                <strong className="text-[9px] font-black text-rose-800 uppercase tracking-widest block">⚠️ WHAT LOOKS WEAK</strong>
                <p className="text-slate-655 font-semibold mt-1">Missing performance profiling logs. Add cache hit ratio stats to portfolio description.</p>
              </div>
            </div>
          </div>
        )}

        {/* Engineering Development Tracker Summary */}
        {blueprint && (
          <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200/60 shadow-sm space-y-4">
            <h3 className="text-base font-black text-slate-900 font-display flex items-center gap-2">
              <Compass className="w-5 h-5 text-indigo-500 shrink-0" />
              <span>Engineering Mentor Tracker</span>
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center text-slate-500 font-black uppercase tracking-wider text-[10px]">
                <span>Overall Implementation</span>
                <span>{(() => {
                  const phases = blueprint.roadmap || [];
                  let totalTasks = 0;
                  let completedCount = 0;
                  phases.forEach((p: any, pIdx: number) => {
                    const tasksList = p.tasks || [];
                    totalTasks += tasksList.length;
                    tasksList.forEach((_: any, tIdx: number) => {
                      if (completedTasks[`${pIdx}-${tIdx}`]) completedCount++;
                    });
                  });
                  return totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;
                })()}%</span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200">
                <div 
                  className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-500" 
                  style={{
                    width: `${(() => {
                      const phases = blueprint.roadmap || [];
                      let totalTasks = 0;
                      let completedCount = 0;
                      phases.forEach((p: any, pIdx: number) => {
                        const tasksList = p.tasks || [];
                        totalTasks += tasksList.length;
                        tasksList.forEach((_: any, tIdx: number) => {
                          if (completedTasks[`${pIdx}-${tIdx}`]) completedCount++;
                        });
                      });
                      return totalTasks > 0 ? (completedCount / totalTasks) * 100 : 0;
                    })()}%`
                  }} 
                />
              </div>

              <div className="space-y-2 pt-2">
                {(blueprint.roadmap || []).slice(0, 4).map((p: any, pIdx: number) => {
                  const tasksList = p.tasks || [];
                  const compCount = tasksList.filter((_: any, tIdx: number) => completedTasks[`${pIdx}-${tIdx}`]).length;
                  const isDone = compCount === tasksList.length && tasksList.length > 0;
                  return (
                    <div key={pIdx} className="p-3 bg-slate-50 border border-slate-150 rounded-xl flex items-center justify-between gap-3">
                      <div className="overflow-hidden">
                        <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block leading-tight">PHASE {pIdx + 1}</span>
                        <span className="truncate block mt-0.5 text-slate-750 font-bold">{p.title}</span>
                      </div>
                      <span className={cn(
                        "text-[8px] font-black px-1.5 py-0.5 rounded shrink-0 border",
                        isDone ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-blue-50 text-blue-650 border-blue-100"
                      )}>
                        {isDone ? "COMPLETED" : `${compCount}/${tasksList.length} TASKS`}
                      </span>
                    </div>
                  );
                })}
                <button 
                  onClick={() => setActiveSubTab("roadmap")}
                  className="w-full text-center py-2 text-[10px] font-black text-indigo-650 uppercase tracking-wider hover:text-indigo-800 transition-colors cursor-pointer border border-dashed border-indigo-200 rounded-xl bg-indigo-50/20"
                >
                  View Full 12-Phase Roadmap
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Project Copilot Widget */}
        <div className="bg-white rounded-[2.5rem] border border-slate-200/60 shadow-sm overflow-hidden flex flex-col h-[400px]">
          <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-650 relative">
              <Bot className="w-4.5 h-4.5 animate-pulse" />
              <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-500 border-2 border-white" />
            </div>
            <div>
              <strong className="text-xs font-black text-slate-800 block">Project Intelligence Copilot</strong>
              <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block mt-0.5">Systems Design Advisor</span>
            </div>
          </div>

          <div className="flex-grow overflow-y-auto p-4 space-y-4 bg-slate-50/20 text-xs leading-relaxed">
            {copilotMessages.map(m => (
              <div key={m.id} className={cn("flex gap-2 max-w-[90%]", m.role === "user" ? "ml-auto flex-row-reverse" : "self-start")}>
                <div className={cn("w-6 h-6 rounded-md flex items-center justify-center text-[10px] shrink-0 border", m.role === "copilot" ? "bg-indigo-50 border-indigo-100 text-indigo-650" : "bg-slate-900 text-white")}>
                  {m.role === "copilot" ? <Bot className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                </div>
                <div className={cn("p-3 rounded-2xl shadow-sm border", m.role === "copilot" ? "bg-white border-slate-150 text-slate-700" : "bg-slate-900 border-slate-900 text-white")}>
                  {m.content.split("\n").map((line, lIdx) => {
                    if (line.startsWith("### ")) return <h4 key={lIdx} className="font-black text-slate-900 mt-2 mb-1 first:mt-0 font-display">{line.replace("### ", "")}</h4>;
                    if (line.startsWith("- ") || line.startsWith("* ")) return <li key={lIdx} className="ml-3 list-disc text-slate-650 font-bold my-0.5">{line.replace(/^[-*]\s+/, "")}</li>;
                    return <p key={lIdx} className="my-0.5">{line}</p>;
                  })}
                </div>
              </div>
            ))}
            {copilotLoading && (
              <div className="flex gap-2 max-w-[80%] self-start animate-pulse">
                <div className="w-6 h-6 rounded-md bg-indigo-50 border border-indigo-100 text-indigo-650 flex items-center justify-center shrink-0">
                  <Bot className="w-3.5 h-3.5 animate-spin" />
                </div>
                <div className="p-3 bg-white border border-slate-150 text-slate-400 rounded-2xl font-bold">
                  Evaluating architecture parameters...
                </div>
              </div>
            )}
          </div>

          <div className="p-2.5 border-t border-slate-100 bg-white flex items-center gap-2">
            <input
              type="text"
              disabled={copilotLoading}
              placeholder="Ask custom system design tradeoffs..."
              value={copilotInput}
              onChange={e => setCopilotInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") handleCopilotSend();
              }}
              className="flex-grow p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:bg-white"
            />
            <button
              disabled={copilotLoading || !copilotInput.trim()}
              onClick={() => handleCopilotSend()}
              className="p-2 bg-slate-900 text-white rounded-lg hover:bg-indigo-600 transition-colors disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <RemainingUsageBadge featureName="project_generation" />
      </div>
      <UpgradeBanner isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} featureName="project_generation" />
    </div>
  );
}
