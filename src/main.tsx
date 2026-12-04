import { createRoot } from 'react-dom/client';
import { createPptb } from './adapters/pptb';
import { Explorer } from './ui/Explorer';
import './ui/styles.css';

const root = createRoot(document.getElementById('root')!);
root.render(<Explorer host={createPptb()} />);
