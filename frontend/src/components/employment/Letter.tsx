import logo from './letterhead.png';
import { renderPage, type Draft } from './templates';

export function Letter({draft,page}:{draft:Draft;page:number}) {
  return <article className="el-paper" data-page={page+1} aria-label={'Page '+(page+1)}>
    {!draft.master.customPages && <img src={logo} alt="iFocus Systec"/>}
    <div dangerouslySetInnerHTML={{__html:renderPage(page,draft)}}/>
  </article>;
}
