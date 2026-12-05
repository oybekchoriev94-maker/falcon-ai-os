import os

routes = {
    'queue': 'reception',
    'voice-intake': 'reception-voice',
    'ai-scribe': 'scribe',
    'documents': 'hujjatlar',
    'monitoring': 'xodim-nazorati',
    'staff': 'xodim-reestri',
    'tasks': 'vazifalar',
    'security': 'alerts',
    'payments': 'billing',
    'analytics': 'insights',
    'referrals': 'b2b',
    'clinics': 'klinikalar',
    'kiosks': 'kiosk-devices',
    'sync': 'erp-sinxronizatsiya',
    'settings': 'onboarding'
}

base_dir = r'C:/Projects/falcon-ai-os/frontend/src/app/(dashboard)'

for alias, target in routes.items():
    folder = os.path.join(base_dir, alias)
    os.makedirs(folder, exist_ok=True)
    page_file = os.path.join(folder, 'page.tsx')
    content = f'export {{ default }} from "../{target}/page";\n'
    with open(page_file, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f'Created {alias} -> ../{target}/page')

print('All 15 routes created successfully!')
