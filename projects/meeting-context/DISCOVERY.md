# Meeting Context AI - Discovery Document

## Problem Deep-Dive

### Current State
- People use: Otter, Fireflies, Granola, Mem, Notion Q&A, Tactile, Fathom
- Workflow: Join meeting → AI records → Get transcript/summary → Manually copy to notes/CRM

### Pain Points
1. **Disconnected from context** - Meeting notes don't connect to what you already know (past emails, CRM notes, project tasks)
2. **No pre-meeting prep** - Can't surface "what did I discuss with this person last time?"
3. **Siloed summaries** - AI summarizes what happened, not how it connects to your work
4. **Manual follow-through** - Have to manually copy action items to task managers

### Target Customer

**Primary Persona:** Account Executive / Customer Success Manager
- 50-200 person companies
- 5-15 meetings/week
- Uses: Salesforce/HubSpot, Slack, Google Workspace
- Pain: Can't remember what was discussed in last meeting with client
- Current workaround: Scroll through email chains manually

**Secondary:** Product Manager
- Similar pain with stakeholder meetings
- Needs: Connect meeting context to Jira/Linear tasks

## Competitive Landscape

| Tool | Strength | Weakness |
|------|----------|----------|
| Otter.ai | Transcription accuracy, live notes | No context connection, generic summaries |
| Fireflies | Good integration, search | Silos meetings from actual work |
| Granola | Notes-first design | No pre-meeting context |
| Fathom | Free tier, simplicity | Basic features |
| Mem | AI notes, self-organizing | Not meeting-specific |
| Notion Q&A | Knowledge base | Not connected to meetings |
| Tactile | Meeting intelligence | New, unproven |

### Gap Analysis
- None connect to your actual work context (email, CRM, projects)
- None do "pre-meeting briefing" from connected sources
- None synthesize "what we discussed" + "what we already know"

## Solution

### Core Feature: Pre-Meeting Briefing
Before any meeting, user clicks "Prepare" → AI surfaces:
- Last 3 emails with this person/company
- Last meeting notes
- Related CRM deals/tickets
- Open tasks/action items

### Core Feature: Context-Aware Summary
After meeting, instead of generic summary:
- "Discussed X, which relates to Y deal in Salesforce"
- "Mentioned Z concern from last week's ticket"
- Auto-creates follow-up tasks in connected tools

### Core Feature: Cross-Meeting Memory
- Ask: "What have I discussed with this client about pricing?"
- AI searches all past meetings + emails + notes

## Revenue Model

### Pricing Tiers
| Tier | Price | Features |
|------|-------|----------|
| Starter | $19/mo | 5 meetings/mo, basic summaries |
| Pro | $49/mo | Unlimited, full context, CRM sync |
| Team | $99/mo/user | Team library, admin controls |

### LTV/CAC
- Target CAC: <$100 (product-led growth)
- Target LTV: $600-1200
- LTV:CAC ratio target: 6:1

## Go-to-Market

### Initial Focus
- Sales teams using Salesforce
- Single integration first (Salesforce) → expand

### Launch Strategy
1. Product Hunt launch
2. LinkedIn content (founder-led)
3. Free tier → upsell

## Next Steps
- [ ] Validate with 5 potential users
- [ ] Build prototype (MVP: pre-meeting briefing)
- [ ] Test pricing assumptions
