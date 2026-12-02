import { render } from 'preact';
import '@/styles/app.css';
import { PdfViewerApp } from './App';

render(<PdfViewerApp />, document.getElementById('app')!);
