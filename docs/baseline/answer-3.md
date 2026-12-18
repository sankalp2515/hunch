I can't give you the five posts, because every tool I could use to search Reddit or Hacker News was blocked in this session. The web search (Firecrawl), page scraping, the shell and the browser (Skyvern) all returned permission errors, and nothing was retrieved. I won't write quotes or links from memory, because they would be invented and you'd be making a build decision on them.

**To fix it**, either grant permission to one of these and I'll rerun the search:
- `mcp__claude_ai_Firecrawl__firecrawl_search` and `firecrawl_scrape`
- `mcp__skyvern__skyvern_browser_session_create`

**Or do it yourself in about 15 minutes**, using these searches:
- HN, via the Algolia search at hn.algolia.com, set to "Comments", sorted by date: `meeting notes jira`, `transcript jira tickets`, `action items jira`, `"Ask HN" meeting notes tickets`.
- Reddit, via Google `site:reddit.com` with these phrases: "meeting notes" "create tickets" jira, "action items" "jira" manually, "after every meeting" jira tickets.
- Subreddits to browse: r/ProductManagement, r/scrum, r/agile, r/jira, r/projectmanagement.
- Filter for posts from the last 3–6 months where someone describes doing this by hand or asks for a tool. Ignore posts that only mention the topic in passing.

**What I'd expect, from general knowledge only (not verified, not evidence):**
- The pain is real, but the space is crowded. Fireflies, Otter, Fellow, Atlassian's own AI features (Rovo) and others already push action items into Jira.
- The usual complaint is that AI-extracted tickets are low quality (vague, duplicated, missing context), more than that no tool exists. A new product has to win on ticket quality and fit with the team's own Jira conventions.
- Ask each person you find what they currently use and why it falls short. If nobody can name a specific failure, that's a warning sign.

Once you give me access, I'll return five people with the link and exact quote for each. If I find fewer than five real matches, I'll say so rather than pad the list.
