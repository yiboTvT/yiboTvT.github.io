// Community links discovered in README files or explicitly configured for a project.
// Maintainer groups must stay distinct from user groups; only the framework project shows them.
export const developerGroupPattern = /开发者?\s*(?:QQ\s*)?群|開發者?\s*(?:QQ\s*)?群|developer\s*(?:qq\s*)?group/i;

export const isDeveloperGroup = link => link?.groupKind === 'developer' || developerGroupPattern.test(link?.label || '');

export function extractCommunity(markdown = '') {
  const links = [];
  const add = item => {
    const identity = item.value || item.url || item.label;
    const existing = links.find(link => link.type === item.type && (link.value || link.url || link.label) === identity);
    if (!existing) links.push(item);
  };
  for (const [, label, url] of markdown.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)) {
    const developer = developerGroupPattern.test(label);
    if (/discord(?:\.gg|\.com\/invite)/i.test(url)) add({ type: 'discord', label: 'Discord', url });
    else if (/pd\.qq\.com/i.test(url)) add({ type: 'qq-channel', label: /频道|頻道/i.test(label) ? label : 'QQ Channel', url });
    else if (/qm\.qq\.com/i.test(url)) add({ type: 'qq', label: label || 'QQ', value: label.match(/\d{6,12}/)?.[0], url, groupKind: developer ? 'developer' : 'user' });
  }
  for (const line of markdown.split(/\r?\n/)) {
    if (!(/QQ|用户群|用戶群|交流群/i.test(line) || developerGroupPattern.test(line))) continue;
    const developer = developerGroupPattern.test(line);
    for (const match of line.matchAll(/(?<!\d)(\d{6,12})(?!\d)/g)) {
      add({ type: 'qq', label: `${developer ? '开发者群' : 'QQ'} ${match[1]}`, value: match[1], groupKind: developer ? 'developer' : 'user' });
    }
  }
  return links;
}

export function communityIdentity(link) {
  if (link.type === 'qq') {
    const number = link.value || (link.label || '').match(/\d{6,12}/)?.[0];
    if (number) return `qq:${number}`;
  }
  return `${link.type}:${link.url || link.value || link.label}`;
}

// Explicit configuration wins; a README link only fills in a missing URL.
export function mergeCommunityLinks(configured = [], discovered = []) {
  const links = [];
  for (const link of [...configured, ...discovered]) {
    const existing = links.find(item => communityIdentity(item) === communityIdentity(link));
    if (!existing) links.push({ ...link });
    else if (!existing.url && link.url) existing.url = link.url;
  }
  return links;
}
