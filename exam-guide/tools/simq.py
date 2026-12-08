"""Fast near-duplicate lookup for question paraphrases: inverted word index, then difflib ratio."""
import re, difflib, collections


def norm(t):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', (t or '').lower())).strip()


class Index:
    def __init__(self, texts=()):
        self.items, self.words, self.post = [], [], collections.defaultdict(list)
        for t in texts:
            self.add(t)

    def add(self, n):
        i = len(self.items)
        ws = set(n.split())
        self.items.append(n)
        self.words.append(ws)
        for w in ws:
            self.post[w].append(i)

    def best(self, n, th=0.85):
        ws = set(n.split())
        if not ws:
            return 0.0
        cnt = collections.Counter()
        for w in ws:
            p = self.post.get(w)
            if p and len(p) < 2000:
                cnt.update(p)
        b = 0.0
        sm = difflib.SequenceMatcher(None, '', n)
        for i, c in cnt.items():
            if c < 0.4 * min(len(ws), len(self.words[i])):
                continue
            sm.set_seq1(self.items[i])
            if sm.real_quick_ratio() < th or sm.quick_ratio() < th:
                continue
            r = sm.ratio()
            if r > b:
                b = r
        return b
