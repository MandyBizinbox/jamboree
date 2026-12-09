#!/usr/bin/env python3
"""Parse legacy WSJ workbooks without executing formulas or loading external links.
Only the main participant sheet is staged; auxiliary sheets are reported.
All values are unverified source evidence, not normalized participant fields.
"""
import sys, io, zipfile, json, hashlib, re, posixpath
import xml.etree.ElementTree as ET

NS = {'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
LAYOUTS = {
 'youth': ('Sheet1','a383aecff23df84f00fd7015b38b9e735ee1f4f83a5df8200f5297001e2c76da','P','Q'),
 'adult': ('Sheet1','8ecd805856f5a3dac6fb8ba8d5a8a1e8c0b768f1493941245c806c0a27a0f29b','R','S'),
 'solidarity': ('Copy of Sheet1','f746cb5a934132a5b930f6893b6b66adf6166496b08e2c0c815a77ca718c4b7f','P','Q'),
}
MAX_BYTES = 5*1024*1024
MAX_XML = 40*1024*1024

def parse(data, source):
    if source not in LAYOUTS or len(data)>MAX_BYTES:
        raise ValueError('Invalid source or upload size')
    name, expected, surname, firstname = LAYOUTS[source]
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        entries=z.infolist()
        if len(entries)>500 or sum(x.file_size for x in entries)>MAX_XML or len({x.filename for x in entries})!=len(entries):
            raise ValueError('Workbook archive exceeds limits or has duplicate entries')
        def xml(path):
            raw=z.read(path)
            if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
                raise ValueError('XML declarations not permitted')
            return ET.fromstring(raw)
        book=xml('xl/workbook.xml')
        sheets=book.findall('m:sheets/m:sheet',NS)
        sheet=next((s for s in sheets if s.get('name')==name),None)
        if sheet is None: raise ValueError('Expected worksheet not found')
        rels=xml('xl/_rels/workbook.xml.rels')
        rel=next((r for r in rels if r.get('Id')==sheet.get(REL)),None)
        if rel is None or rel.get('TargetMode')=='External': raise ValueError('Invalid worksheet relationship')
        target=rel.get('Target','')
        target=posixpath.normpath(target.lstrip('/') if target.startswith('/') else 'xl/'+target)
        if not re.fullmatch(r'xl/worksheets/sheet[0-9]+\.xml',target):
            raise ValueError('Unsupported worksheet target')
        shared=[]
        if 'xl/sharedStrings.xml' in z.namelist():
            shared=[''.join(t.text or '' for t in item.findall('.//m:t',NS)) for item in xml('xl/sharedStrings.xml')]
        def cell_value(c):
            t=c.get('t','n')
            v=c.findtext('m:v',namespaces=NS)
            if t=='s': return shared[int(v)]
            if t=='inlineStr': return ''.join(x.text or '' for x in c.findall('m:is//m:t',NS))
            return v
        headers=None; rows=[]; skipped=0; formula_count=0; seen=set()
        for row in xml(target).findall('m:sheetData/m:row',NS):
            rn=int(row.get('r','0'))
            if rn<1 or rn>100000 or rn in seen: raise ValueError('Invalid worksheet row')
            seen.add(rn)
            values={}; meta={}
            for c in row.findall('m:c',NS):
                ref=re.fullmatch(r'([A-Z]{1,3})([0-9]+)',c.get('r',''))
                if not ref or int(ref[2])!=rn: raise ValueError('Invalid cell address')
                col=ref[1]; val=cell_value(c)
                formula=c.find('m:f',NS) is not None
                if formula: formula_count+=1
                if val is None or val=='': continue
                if len(val)>32767: raise ValueError('Cell exceeds limit')
                values[col]=val
                if rn>1 and (c.get('t','n') not in ('s','inlineStr','str') or formula):
                    meta[col]={'type':c.get('t','n'),'style':c.get('s'),'formulaCached':formula}
            if rn==1:
                headers=values
                fingerprint=hashlib.sha256(json.dumps(headers,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode()).hexdigest()
                if fingerprint!=expected: raise ValueError('Workbook headers differ from approved source layout')
                continue
            if not values: continue
            if not (str(values.get(surname,'')).strip() and str(values.get(firstname,'')).strip()):
                skipped+=1
                # preserve nonempty rows, including ambiguous identity rows, for manual review
            values['_source_metadata']={'cellTypes':meta,'identityIncomplete':not bool(values.get(surname) and values.get(firstname))}
            rows.append({'rowNumber':rn,'values':values})
            if len(rows)>10000: raise ValueError('Too many populated rows')
        if headers is None: raise ValueError('Missing workbook header')
        return {'source':source,'rows':rows,'summary':{'sheet':name,'headers':len(headers),'rows':len(rows),'incompleteNames':skipped,'formulaCells':formula_count,'auxiliarySheets':[s.get('name') for s in sheets if s is not sheet],'digest':hashlib.sha256(data).hexdigest()}}

if __name__=='__main__':
    try:
        raw=sys.stdin.buffer.read(MAX_BYTES+1)
        output=parse(raw,sys.argv[1])
        encoded=json.dumps(output,ensure_ascii=True,separators=(',',':')).encode()
        if len(encoded)>32*1024*1024: raise ValueError('Parsed output exceeds limit')
        sys.stdout.buffer.write(encoded)
    except Exception:
        # Never include personal data, workbook contents or filesystem paths in errors.
        sys.stderr.write('Invalid XLSX, unsupported layout or workbook limits exceeded\n')
        sys.exit(2)
