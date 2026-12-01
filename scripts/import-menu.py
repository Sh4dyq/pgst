import re,json
from pathlib import Path
text=Path('../recipes-extracted.txt').read_text(encoding='utf-8')
cats=['Цветы и соблазны','Цитрус и неон','Вишня и багрянец','Кола, миндаль и анис','Сады и тёмные ягоды','Дыня, мята и иллюзии','Шоты: печати Pandemonium','Энергетики: зелёный импульс','Энергетики: ягодный разряд']
records=[]; ingredients={}
matches=list(re.finditer(r'^([0-9]{2})  ([A-Za-z][A-Za-z ]+)\n(Высокий|Низкий|Рюмка)',text,re.M))
for i,m in enumerate(matches):
    n=int(m[1]); section=text[m.start():matches[i+1].start() if i+1<len(matches) else text.index('---PAGE---',m.end())]
    profile=re.search(r'Профиль: (.+)',section)[1]
    lines=section.splitlines(); recipe=[]
    for line in lines[2:]:
        if line.startswith('Смешать'):break
        recipe.append(line)
    raw=' '.join(recipe).replace('до рабочего уровня','наличие')
    parts=[]
    for p in raw.split(';'):
        p=p.strip().rstrip('.')
        name,amount=re.split(r'\s+-\s+',p,maxsplit=1)
        name=name.strip(); amount=amount.strip()
        key=name
        if name not in ingredients:
            ingredients[name]={'id':f'i{len(ingredients)+1}','name':name,'unit':'шт.' if name=='лимон' else 'наличие' if name=='лёд' else 'мл','group':'Энергетики' if name.startswith('энергетик') else 'Сиропы' if 'сироп' in name else 'Алкоголь' if name in ['джин сакура','водка','амаретто','самбука','вермут бьянко','вишнёвая настойка'] else 'Прочее' if name in ['лёд','лимон'] else 'Основы'}
        parts.append({'id':ingredients[name]['id'],'amount':int(re.search(r'\d+',amount)[0]) if re.search(r'\d+',amount) else 0})
    cat=(n-1)//6 if n<=42 else 7 if n<=47 else 8
    method=re.search(r'(Смешать.*?)(?=\nПрофиль:)',section,re.S)[1].replace('\n',' ')
    volume=int(re.search(r'\|  (\d+) мл',section)[1])
    records.append({'id':str(n),'name':m[2],'category':cats[cat],'profile':profile,'volume':volume,'glass':lines[1].split('|')[0].strip(),'parts':parts,'method':method,'energy':n>=43,'color':['#ed82bd','#bf8eea','#efa64a','#ed686f','#8d4368','#aa7d52','#ae6baf','#82bb67','#9e74cb'][cat]})
assert len(records)==52
for r in records:assert sum(p['amount'] for p in r['parts'] if next(x for x in ingredients.values() if x['id']==p['id'])['unit']=='мл')==r['volume'],r
Path('lib/menu.json').write_text(json.dumps({'categories':cats,'ingredients':list(ingredients.values()),'drinks':records},ensure_ascii=False,indent=2),encoding='utf-8')
print(f'Imported {len(records)} drinks, {len(ingredients)} ingredients including ice and lemon')
