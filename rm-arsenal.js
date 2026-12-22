/*
 * Risk Mitigation Arsenal: actions when a Realtor goes cold (DRAFT, Dec 17 2026; pending Director/Daniel approval).
 * Each strategy: when to use it, the concrete steps, and how success is measured.
 * Compliance: no thing of value is given for referrals; any co-marketing or events are compliance-approved
 * with costs shared by fair share; no rate or approval promises.
 */
(function (global) {
  'use strict';
  var ARSENAL = [
    { id: 1, name: 'Personal relationship call', when: 'Any relationship with no meaningful contact in 30+ days',
      steps: 'Owner calls (not text). Ask about their current listings, buyers and what is working this quarter. Log the outcome the same day.',
      measure: 'Conversation with an outcome logged by the deadline' },
    { id: 2, name: 'In-person Break Bread', when: 'No contact in 60+ days, or a Channel/A/B partner who has slowed',
      steps: 'Book coffee or lunch within two weeks. Bring their Power BI numbers and one specific idea for their business.',
      measure: 'Meeting held and logged; next step agreed' },
    { id: 3, name: '2027 business planning session', when: 'Any active partner without a 2027 planning session',
      steps: 'Review their 2026 production with us, their 2027 goals, and agree on one or two joint initiatives with dates.',
      measure: 'Business Planning activity logged with agreed initiatives' },
    { id: 4, name: 'LP + RM joint strategy meeting', when: 'Partner with an assigned LP whose referrals are down',
      steps: 'RM and LP meet the agent together; review shared buyers, service experience and how updates reach them.',
      measure: 'Joint meeting logged; any service gap has an owner and date' },
    { id: 5, name: 'Lost-deal review', when: 'Referrals down while the agent is still closing (Power BI shows recent closes)',
      steps: 'Ask directly where recent buyers financed and why. Record the lender and the reason.',
      measure: 'Reason captured; competitor risk flag updated if a competitor is named' },
    { id: 6, name: 'Service recovery', when: 'Competitor risk flagged, or satisfaction rated 3 or lower',
      steps: 'Owner and leadership acknowledge the issue, fix it, and confirm the fix with the agent within 7 days.',
      measure: 'Issue resolved and confirmed with the agent' },
    { id: 7, name: 'Communication standards agreement', when: 'Service complaints or slowed referrals after a recent file',
      steps: 'Agree how and when the agent hears about shared files (Tuesday updates, milestone texts, closing confirmation).',
      measure: 'Standards recorded on the profile and followed on the next file' },
    { id: 8, name: 'Call from Daniel or Mackenzie', when: 'Channel, A or B partner with no referral in 60+ days, or any partner after a file or service issue',
      steps: 'Daniel calls to reaffirm the partnership; Mackenzie calls when the issue was operational (file, closing or communication). Owner briefs them first.',
      measure: 'Leadership call held and logged; agent responds or books a meeting' },
    { id: 9, name: 'Market & financing briefing', when: 'Relationship active but referrals flat',
      steps: 'Share a compliance-approved market and financing update they can use with buyers this month.',
      measure: 'Briefing delivered and logged' },
    { id: 10, name: 'Buyer pipeline review', when: 'Agent has active buyers but few referrals to us',
      steps: 'Walk their buyers who are not pre-approved yet and offer consultation appointments.',
      measure: 'New Velocify referral within 30 days' },
    { id: 11, name: 'Thoughtful gift', when: 'Cold partner with a personal detail on file (birthday, milestone, recent listing or closing)',
      steps: 'Send a personal, modest gift within NFM gift limits with a handwritten note. Never tied to or conditioned on referrals.',
      measure: 'Gift sent and logged; agent responds within 14 days' },
    { id: 12, name: 'Compliance-approved co-marketing', when: 'Listing-focused agents',
      steps: 'Offer approved co-branded listing or open-house materials (ListReports), costs split by fair share.',
      measure: 'Materials in use; referrals from listing traffic' },
    { id: 13, name: 'Past-client database program', when: 'Agents with a large past-client base and slowed new business',
      steps: 'Set up HomeBot home-value reports for their past clients to surface move-up and purchase opportunities.',
      measure: 'Program active; referrals sourced from past clients' },
    { id: 14, name: 'Total Expert nurture enrollment', when: 'New Realtor meeting held without enrollment recorded',
      steps: 'Enroll the agent in the Total Expert campaign the same day as the meeting and log the enrollment.',
      measure: 'Enrollment recorded in the RM Tracker' },
    { id: 15, name: 'New-agent 30-60-90 onboarding', when: 'Agent met for the first time in the last 90 days',
      steps: 'Day 30: value touch. Day 60: pipeline review. Day 90: business planning and first-referral ask.',
      measure: 'Three onboarding touches logged; first referral by day 90' },
    { id: 16, name: 'Growth path plan', when: 'C partner one or two closes from B, or B partner near A',
      steps: 'Set a written tier target (C→B: 2 closes, B→A: 4 closes) with a monthly referral goal and review date.',
      measure: 'Tier movement confirmed in the next Power BI upload' },
    { id: 17, name: 'Office or team presentation', when: 'Agent on a team or brokerage with several unworked agents',
      steps: 'Present to their team meeting with the agent as sponsor; offer follow-up meetings to new agents.',
      measure: 'Presentation held; new agent meetings booked' },
    { id: 18, name: 'Closing follow-through', when: 'Agent closed with us in the last 90 days but has not referred since',
      steps: 'Debrief the last transaction, thank them with a handwritten note, and ask about their next buyer.',
      measure: 'Debrief logged; next referral within 45 days' },
    { id: 19, name: 'Social media engagement', when: 'Any cold partner who is active on social media',
      steps: 'For two weeks, like, comment on and share their listings and wins; congratulate closings and milestones publicly. Use approved NFM accounts and branding.',
      measure: 'Engagement logged; agent replies or reconnects' },
    { id: 20, name: 'Reactivation track', when: 'No qualifying business for 90+ days',
      steps: 'Follow the existing 90-day reactivation workflow in the RM Tracker (unchanged).',
      measure: 'Verified referral or Power BI production after reactivation' }
  ];
  var byId = {}; ARSENAL.forEach(function (s) { byId[s.id] = s; });
  var api = { ARSENAL: ARSENAL, get: function (id) { return byId[id]; }, status: 'Draft · pending approval' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else global.RmArsenal = api;
})(typeof window !== 'undefined' ? window : globalThis);
