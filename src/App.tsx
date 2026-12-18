import {useEffect} from 'react'
import {AppProvider,home,useApp,useHash} from './ctx'
import {StoreProvider,useStore} from './store'
import {Header} from './components/Header'
import {AuthPage} from './pages/AuthPage'
import {ResetPage} from './pages/ResetPage'
import {RoomsPage,TodayPage} from './pages/RoomsPage'
import {RoomPage} from './pages/RoomPage'
import {NewRoom} from './pages/NewRoom'
import {JoinPage} from './pages/JoinPage'
import {ProfilePage} from './pages/ProfilePage'
import {EditProfile} from './pages/EditProfile'
import {RoomSettings} from './pages/RoomSettings'
import {UserPage} from './pages/UserPage'
function Shell(){
  const page=useHash(),{t}=useApp(),{rooms,profile,me,ready}=useStore()
  const rm=page.match(/^room\/([\w-]+)$/),rs=page.match(/^room\/([\w-]+)\/settings$/),id=rm?rm[1]:rs?rs[1]:'',room=rooms.find(r=>r.id===id)
  const jn=page.match(/^join\/([\w-]+)$/),us=page.match(/^u\/([\w.]{1,20})$/) // someone else's profile: #u/username
  const rst=page.match(/^reset\/([0-9a-f]{64})$/),pwp=page==='forgot'||!!rst // forgotten password
  const auth=!me||page==='login'||page==='signup'||pwp // not signed in: only Sign up / Log in / password reset
  const nav=rm||rs||jn||page==='new'?'rooms':page.startsWith('profile')||us?'profile':page,split=auth||page==='today',compact=split||page==='new'||!!rs||!!jn||!!us||page.startsWith('profile')
  useEffect(()=>{if(!ready)return;if(!me&&page!=='login'&&page!=='signup'&&!pwp)location.hash='login';else if(me&&(page==='login'||page==='signup'))location.hash=home()},[ready,me,page,pwp])
  useEffect(()=>{document.body.classList.toggle('au',split)},[split])
  useEffect(()=>{document.documentElement.style.setProperty('--me',profile.color)},[profile.color]) // my tick / avatar colour
  if(!ready)return null
  const body=pwp?<ResetPage key={page} token={rst?.[1]}/>:auth?<AuthPage mode={page==='signup'?'su':'li'}/>:page==='rooms'?<RoomsPage/>:page==='today'?<TodayPage/>:page==='profile'?<ProfilePage/>:page==='profile/edit'?<EditProfile/>:rm?<RoomPage id={id}/>:rs?<RoomSettings id={id}/>:page==='new'?<NewRoom/>:jn?<JoinPage token={jn[1]}/>:us?<UserPage username={us[1]}/>:<p className="mut">{t('nf')}</p>
  return <>
    <header className={'hero'+(compact?' cmp':'')+(page==='profile'||us?' pf':'')}><div className="orb" aria-hidden="true"/>
      <div className="wrap"><Header page={nav} bare={auth} back={auth||page==='today'?undefined:'today'}/>{!compact&&<><h1>{rm&&room?room.name:t(nav+'_t')}</h1><p className="sub">{t(rm?'room_s':nav+'_s')}</p></>}</div></header>
    <main><div className="wrap" id="v">{body}</div></main><footer>{t('ft')}</footer></>
}
export default function App(){return <AppProvider><StoreProvider><Shell/></StoreProvider></AppProvider>}
