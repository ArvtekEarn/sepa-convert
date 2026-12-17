"""Validate SEPA XML files against the official ISO 20022 XSDs in tests/xsd/ (downloaded from iso20022.org).
The version is read from the namespace. Usage: python3 -I tests/xsd_check.py file.xml [...]  -> exit 1 on any error."""
import sys, os
from lxml import etree
here = os.path.dirname(os.path.abspath(__file__))
bad = 0
for f in sys.argv[1:]:
    doc = etree.parse(f)
    ns = etree.QName(doc.getroot()).namespace
    ver = ns.rsplit(':', 1)[1]
    schema = etree.XMLSchema(etree.parse(os.path.join(here, 'xsd', ver + '.xsd')))
    if schema.validate(doc): print('valid', ver, os.path.basename(f))
    else:
        bad += 1
        for e in schema.error_log: print('INVALID', os.path.basename(f), e.line, e.message)
sys.exit(1 if bad else 0)
