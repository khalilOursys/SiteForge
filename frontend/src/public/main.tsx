import { createRoot } from 'react-dom/client';
import { PublicSiteApp } from './PublicSiteApp';
import '../index.css';

// Entry of the published sites' bundle (`public-site.html`, step 13).
createRoot(document.getElementById('root')!).render(<PublicSiteApp />);
