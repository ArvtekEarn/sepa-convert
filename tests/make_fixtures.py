"""Make the test spreadsheets in tests/fixtures/ with openpyxl (run once; the files are committed)."""
import os, openpyxl
here = os.path.dirname(os.path.abspath(__file__)); fx = os.path.join(here, 'fixtures')
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Remboursements'
ws.append(['Bénéficiaire', 'Numéro de compte', 'Montant', 'Communication'])
ws.append(['Société Générale d’Électricité', 'BE71 0961 2345 6769', 1234.56, '+++090/9337/55493+++'])
ws.append(['Zoë Ørsted', 'DE89 3704 0044 0532 0130 00', 12.5, 'RF18 5390 0754 7034'])
ws.append(['Jean Dupont', 'FR1420041010050500013M02606', '0,10', 'Stage été'])
ws.append([None, None, None, None])
ws.append(['Bad IBAN', 'BE71096123456768', 10, '+++090/9337/55494+++'])
ws2 = wb.create_sheet('Notes'); ws2['B3'] = 'hello'; ws2['A1'] = 'x'
wb.save(os.path.join(fx, 'remboursements.xlsx'))
