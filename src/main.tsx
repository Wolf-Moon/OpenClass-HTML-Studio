import React from 'react';
import {createRoot} from 'react-dom/client';
import {HtmlImportDialog} from './htmlImport/HtmlImportDialog';
import './studio.css';
class ErrorBoundary extends React.Component<{children:React.ReactNode},{error:string}> {
  state={error:''};
  static getDerivedStateFromError(e:Error){return {error:e.message};}
  render(){return this.state.error?<main><h1>页面暂时无法显示</h1><p>{this.state.error}</p><button onClick={()=>location.reload()}>重新打开</button></main>:this.props.children;}
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary><HtmlImportDialog/></ErrorBoundary>);
