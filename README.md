# KanbanSync

A full-stack collaborative Kanban board engineered for **software development teams** and **open-source contributors** to plan tasks, sync GitHub issues/PRs/commits/workflows for a target repository, and collaborate in real time with strict role-based access control (`owner`, `editor`, `viewer`).

---

## Why KanbanSync? (Use Cases)

### 1. For Software Engineering Teams
- **Unified Sprint & Code Execution:** Keep task tracking and repository activity in one place—import open GitHub issues directly onto Kanban columns and monitor pull request reviews, commit history, and CI/CD workflow runs per card without constant tab-switching.
- **Clear Role Boundaries (`owner` / `editor` / `viewer`):** Tech leads (`owner`) manage board settings, repository connections, and member permissions; developers (`editor`) create, move, and sync cards/lists; stakeholders or QA observers (`viewer`) follow live progress without accidental edits.
- **Zero-Refresh Live Collaboration:** Authenticated Socket.io rooms synchronize card movements, list updates, and role changes immediately across all connected teammates.
- **Dependency & Blocker Visibility:** Track card blockers (`blockedByCardIds`) across columns so teams can identify bottlenecks early.

### 2. For Open-Source Developers Tracking a Single Repository
- **Personal Contribution Command Center:** Link a single open-source repository (`owner/repo`) to a dedicated board and organize your contributions across custom stages (e.g., *Good First Issues*, *Claimed / In Progress*, *PR Submitted*, *In Review*, *Merged*).
- **One-Click Issue Triage & Import:** Browse issues from the connected repository inside the GitHub drawer and import the exact issues you plan to tackle into actionable Kanban cards—without cloning or cluttering the upstream repo's project board.
- **End-to-End PR, Commit & CI Tracking per Issue:** Attach your fork's or upstream's pull request, recent commits, and GitHub Actions workflow status directly to each imported issue card to track review feedback and build checks until merge.
- **Safe Read-Only Showcase:** Share your contribution tracker with mentors, maintainers, or peers in `viewer` mode so they can inspect your progress live while keeping board mutations locked.

---

## Core Features

- **Kanban Board & Workflow Management:** Create boards, organize tasks across customizable lists, drag-and-drop cards between columns, manage card blockers/dependencies, and edit detailed card metadata.
- **Granular Role-Based Access Control (RBAC):** Enforced at both the Express REST API (`403 Forbidden` on unauthorized mutations) and React UI layers across `owner`, `editor`, and `viewer` roles, with live role updates and member eviction handling.
- **Real-Time Collaboration (Socket.io):** JWT-authenticated Socket.io connections verify board membership on `join-board` and broadcast card, list, member, and GitHub sync updates immediately to `board:<boardId>` rooms.
- **GitHub Repository Integration:**
  - Connect a board to a specific `owner/repo` with an optional Personal Access Token (PAT) for higher rate limits and private repositories.
  - Browse repository issues in `GitHubDrawer` and import individual issues into cards with per-issue loading/error states.
  - Sync Pull Requests, Commits, and GitHub Actions Workflow runs directly onto individual cards.
  - **Token Security:** Stored GitHub tokens are encrypted at rest using **AES-256-GCM** and stripped from every board and member API response.
- **Cascade Data Integrity:** Deleting a list removes all child cards and cleans up `blockedByCardIds` references; deleting a board cascades across all child lists and cards in MongoDB.
- **Responsive Interface:** Adaptive layout across mobile, tablet, laptop, and desktop viewports.

---

## Role-Based Access Control (RBAC) Matrix

| Capability | `owner` | `editor` | `viewer` |
| :--- | :---: | :---: | :---: |
| Rename or delete board | Yes | No | No |
| Invite members, change roles & remove members | Yes | No | No |
| Connect or disconnect GitHub repository | Yes | No | No |
| Create, rename & delete lists | Yes | Yes | No |
| Create, edit, move & delete cards | Yes | Yes | No |
| Import GitHub issues & sync PRs / commits / workflows | Yes | Yes | No |
| View boards, lists, cards & linked GitHub activity | Yes | Yes | Yes |

> **Safeguard:** The primary or last remaining `owner` on a board cannot be demoted or removed (`400 Bad Request`), preventing orphaned boards.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS v4, Socket.io Client |
| **Backend** | Node.js, Express, TypeScript, Socket.io, JWT (`jsonwebtoken`), `bcryptjs` |
| **Database** | MongoDB, Mongoose ODM |
| **Integrations** | GitHub REST API & Webhooks (AES-256-GCM token encryption) |

---

## Architecture Overview

```text
trelloClone/
├── backend/
│   └── src/
│       ├── controllers/     # Auth, Board (RBAC & member management), List, Card, GitHub
│       ├── middleware/      # JWT authentication & board role authorization
│       ├── models/          # Mongoose schemas (User, Board, List, Card, WebhookDelivery)
│       ├── routes/          # Express REST API endpoints (/api/auth, /api/boards, etc.)
│       ├── services/        # GitHub REST API client & AES-256-GCM encryption helpers
│       ├── socket.ts        # JWT-authenticated Socket.io server & board room emitters
│       └── server.ts        # Express & HTTP/Socket.io entry point
└── frontend/
    └── src/
        ├── api/             # Typed REST clients (auth, boards, lists, cards, GitHub)
        ├── components/      # BoardView, BoardsView, CardDetailModal, GitHubDrawer, BoardMembersModal, AuthView
        ├── hooks/           # useBoardSocket for real-time room subscriptions & live sync
        ├── pages/           # LoginPage, SignupPage, BoardsPage, BoardDetailPage
        └── types/           # Shared TypeScript interfaces (kanbansync.ts)
