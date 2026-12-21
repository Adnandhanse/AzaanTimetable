"""Build a compact corpus-trained hybrid search index. No external text or model APIs.

Index is versioned against the exact app corpus, multilingual body text and
app-owned metadata. Runtime uses BM25 postings and quantized latent semantic
vectors; Python/sklearn are build-time dependencies only.
"""
import gzip
import hashlib
import json
import math
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

# Avoid oversubscribed BLAS in CI.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("OMP_NUM_THREADS", "2")
import numpy as np
from sklearn.feature_extraction.text import CountVectorizer, TfidfTransformer
from sklearn.decomposition import TruncatedSVD

ROOT = Path(__file__).resolve().parent
VERSION = "ic-hybrid-v2"
DIM = 80
STOP = set("""a an the of and or to in on for with from by as at is are was were be been being
that this it its which what who whom whose why how when where would could should can
do does did done have has had having may might must will shall then there here if
than so very too not no yes i me my you your he him his she her we our us they them
their said says say narrated reported tafsir
english urdu hindi roman islam islamic chapter book verse surah ayah reference
kya ka ki ke ko se me mein mai main hai hain tha thi the ho hota hoti hote kab kb
kaise kese kahan kaha batao btao mujhe question tafseer hadees pls please bataiye
کیا کی کے کا کو سے میں ہے ہیں تھا تھے تھی اور یہ وہ جو کہ تو بھی نے پر ان اس آپ
تفسیر إن أن من في على إلى عن ما لا لم لن هو هي هذا هذه و
قال كان كانت يكون تفسير""".split())
AR_MARKS = re.compile(r"[\u064B-\u065F\u0670\u06D6-\u06ED]")
WORDS = re.compile(r"[^\W_]+", re.UNICODE)
ASCII = re.compile(r"^[a-z]+$")
def stem(w):
    if not ASCII.fullmatch(w):
        return w
    if len(w)>5 and w.endswith("ness"): w=w[:-4]
    if len(w)>4 and w.endswith("our"): w=w[:-3]+"or"
    if len(w)>6 and w.endswith("ours"): w=w[:-4]+"ors"
    if len(w)>6 and w.endswith("ly"): w=w[:-2]
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    if len(w) > 6 and w.endswith("ing"):
        r = w[:-3]
        if len(r)>3 and r[-1]==r[-2] and r[-1] not in "lsz": r=r[:-1]
        return r
    if len(w)>5 and w.endswith("ed"):
        r=w[:-2]
        if len(r)>3 and r[-1]==r[-2] and r[-1] not in "lsz": r=r[:-1]
        return r
    if len(w)>4 and w.endswith("s") and not w.endswith(("ss","us","is")):
        return w[:-1]
    return w

def tokenize(s):
    # Latin diacritics in many existing Quran translations (e.g. â, î)
    # should not prevent ordinary typed searches from finding those words.
    s="".join(ch for ch in unicodedata.normalize("NFKD",str(s or "")) if not ("\u0300"<=ch<="\u036f"))
    s=re.sub(r"\bqur[’‘'ʼʾʻ\s-]+an\b","quran",s,flags=re.I)
    s=AR_MARKS.sub("", unicodedata.normalize("NFKC",s).lower()).translate(str.maketrans({"ي":"ی","ى":"ی","ك":"ک"}))
    return [stem(w) for w in WORDS.findall(s) if 2<=len(w)<=48 and w not in STOP and not w.isdecimal()]

def put_varint(out,n):
    while n >= 128:
        out.append((n&127)|128);n >>= 7
    out.append(n)

def main():
    t=time.monotonic(); manifest=json.loads((ROOT/"corpus_manifest.json").read_text())
    ids=[]; corpus_hash=hashlib.sha256()
    def rows():
        with gzip.open(ROOT/"corpus.ndjson.gz","rb") as f:
            for line in f:
                corpus_hash.update(line); d=json.loads(line); ids.append(d["id"])
                # Search the body in every bundled language. Chapter metadata
                # helps short duas and editorial stories, but collection labels
                # never become a substitute for evidence.
                body=" ".join(d.get(k,"") or "" for k in ("en","ur","roman","ar"))
                meta=" ".join(str(d.get(k,"") or "") for k in ("chapter","context","storyId"))
                if d["kind"] in ("story","quran"): meta+=" "+d.get("title","")
                tokens=tokenize(body)+tokenize(meta)*(2 if d["kind"] in ("dua","story") else 1)
                yield " ".join(tokens)
    vectorizer=CountVectorizer(analyzer=str.split, lowercase=False, dtype=np.int32)
    X=vectorizer.fit_transform(rows()).tocsr()
    if corpus_hash.hexdigest()!=manifest["sha256"] or len(ids)!=manifest["count"] or len(set(ids))!=len(ids):
        raise RuntimeError("Corpus manifest/record mismatch")
    X.sort_indices(); vocab=vectorizer.get_feature_names_out(); lengths=np.asarray(X.sum(axis=1)).ravel()
    C=X.tocsc(); C.sort_indices(); df=np.diff(C.indptr)
    print(f"counted {X.shape[0]} app passages, {X.shape[1]} terms, {X.nnz} postings ({time.monotonic()-t:.1f}s)",flush=True)

    # The semantic representation is learned locally from parallel source
    # translations (latent semantic analysis). Rare names still participate in BM25.
    eligible=np.flatnonzero((df>=3)&(df<=len(ids)*.80))
    selected=eligible[np.argsort(-df[eligible],kind="stable")[:36000]]
    selected.sort()
    sub=X[:,selected].astype(np.float32).tocsr()
    tfidf=TfidfTransformer(sublinear_tf=True,norm="l2").fit_transform(sub)
    svd=TruncatedSVD(n_components=min(DIM,tfidf.shape[1]-1),n_iter=4,random_state=42)
    dv=svd.fit_transform(tfidf).astype(np.float32)
    mag=np.linalg.norm(dv,axis=1,keepdims=True);dv/=np.maximum(mag,1e-9)
    docvec=np.clip(np.rint(dv*127),-127,127).astype(np.int8)
    # A query uses exactly the same weighted word projection; normalization of
    # input TF-IDF can be omitted since projected query is normalized at runtime.
    # Retain float32 IDF weights and quantize component rows independently.
    idf=np.log((1+len(ids))/(1+df[selected]))+1
    tv=svd.components_.T.astype(np.float32)
    scale=np.max(np.abs(tv),axis=1)/127
    scale=np.maximum(scale,1e-10).astype(np.float32)
    termvec=np.clip(np.rint(tv/scale[:,None]),-127,127).astype(np.int8)
    scale*=idf.astype(np.float32)
    sem_map={int(v):i for i,v in enumerate(selected)}
    print(f"trained {docvec.shape[1]}-dimensional local semantic space ({time.monotonic()-t:.1f}s)",flush=True)

    # Term metadata: delta-coded posting offsets + document frequency + latent
    # row. Binary payload is portable, substantially smaller than JSON postings.
    postings=bytearray(); terms={}
    for i,w in enumerate(vocab):
        offset=len(postings); last=0
        for j in range(C.indptr[i],C.indptr[i+1]):
            doc=int(C.indices[j]); put_varint(postings,doc-last); last=doc
            put_varint(postings,min(255,int(C.data[j])))
        terms[w]=[offset,int(df[i]),sem_map.get(i,-1)]
    doc_lengths=np.minimum(lengths,65535).astype("<u2")
    header={"version":VERSION,"corpusSha":manifest["sha256"],"idSha":hashlib.sha256(("\n".join(ids)+"\n").encode()).hexdigest(),
            "count":len(ids),"dim":int(docvec.shape[1]),"semanticRows":len(selected),"avgLength":float(np.mean(doc_lengths)),
            "postingsBytes":len(postings),"terms":terms,"stop":sorted(STOP)}
    h=json.dumps(header,ensure_ascii=False,separators=(",",":")).encode("utf8")
    path=ROOT/"hybrid-index.bin.gz"
    tmp=path.with_suffix(".tmp")
    with gzip.open(tmp,"wb",compresslevel=5) as f:
        f.write(b"ICHS1\0");f.write(len(h).to_bytes(4,"little"));f.write(h)
        f.write(doc_lengths.tobytes());f.write(docvec.tobytes(order="C"));f.write(termvec.tobytes(order="C"));f.write(scale.astype("<f4").tobytes());f.write(postings)
    os.replace(tmp,path)
    print(json.dumps({"records":len(ids),"terms":len(terms),"semanticTerms":len(selected),"dimensions":docvec.shape[1],
                      "fileBytes":path.stat().st_size,"buildSeconds":round(time.monotonic()-t,1),"explainedVariance":round(float(svd.explained_variance_ratio_.sum()),3)}),flush=True)
if __name__=="__main__":main()
