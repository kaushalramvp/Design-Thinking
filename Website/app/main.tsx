import React from 'react';
import { createRoot } from 'react-dom/client';
import Dashboard from './dashboard';
import './globals.css';

class LocalErrorBoundary extends React.Component<{children:React.ReactNode},{failed:boolean}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed ? <main style={{maxWidth:650,margin:'10vh auto',padding:28}}><h1>AquaWatch needs a refresh</h1><p>Your saved readings are still on this laptop. Refresh the page, or close it and use Start AquaWatch again.</p><button className="button primary" onClick={()=>location.reload()}>Refresh dashboard</button></main> : this.props.children;}
}
createRoot(document.getElementById('root')!).render(<LocalErrorBoundary><Dashboard userName="Laptop"/></LocalErrorBoundary>);
