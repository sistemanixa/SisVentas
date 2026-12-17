(function(){
  'use strict';
  var ownerCurrent=null,ownerDB=null,ownerUser=null,owner='', ownerName='', readyUid='', stops=[], cache={}, channelStops={}, generation=0;
  function sessionName(){return String((window._chatDirectorio||{})[currentUserUid]?.nombre || window._impersonacionOriginal?.user || currentUser || '');}
  function readyChat(event){
    readyUid=String(event.detail&&event.detail.uid||'');
    window.chatIniciarDirectosSeguros();
  }
  document.addEventListener('sisventas:session-ready',readyChat);
  document.addEventListener('sisventas:chat-ready',readyChat);
  function clearSession(){
    readyUid='';ownerCurrent=ownerDB=ownerUser=null;owner='';ownerName='';generation++;
    Object.values(channelStops).forEach(function(stop){stop();});channelStops={};
    stops.forEach(function(stop){stop();});stops=[];cache={};
    window._chatRolServidor='';window._chatDirectorio={};window._chatDirectorioListo=false;window._chatAccesoPresencia=null;
    Object.keys(_chatNoLeidos).forEach(function(channel){delete _chatNoLeidos[channel];});
    if(typeof _chatUltimoTsPorCanal!=='undefined')_chatUltimoTsPorCanal={};
    window.chatRetirarContenido?.();
    if(typeof chatActualizarBadges==='function')chatActualizarBadges();
  }
  document.addEventListener('sisventas:session-ended',clearSession);
  document.addEventListener('sisventas:chat-disabled',clearSession);
  for(const event of ['session-changed','database-changed','role-changed','permissions-changed']){
    document.addEventListener('sisventas:'+event,function(){
      if(!owner||currentOwner())return;
      const resume=owner===currentUserUid&&readyUid===owner&&ownerDB===window.fbDB&&ownerUser===window.fbAuth?.currentUser&&
        !window._impersonacionOriginal&&(event==='role-changed'||event==='permissions-changed');
      clearSession();
      if(resume){readyUid=currentUserUid;window.chatIniciarDirectosSeguros();}
    });
  }
  function refreshUnreadIdentity(){
    var name=sessionName();
    if(ownerName===name)return;
    ownerName=name;
    Object.keys(cache).forEach(function(channel){
      _chatNoLeidos[channel]=Object.values(cache[channel]||{}).filter(function(m){return m.autor!==name&&!_chatFueLeido(m,name);}).length;
    });
    if(typeof chatActualizarBadges==='function')chatActualizarBadges();
  }
  window.chatDirectoId=function(uid){return 'directo_'+[currentUserUid,uid].sort().join('_');};
  function currentOwner(){return !!owner&&(!ownerCurrent||ownerCurrent())&&owner===currentUserUid&&owner===readyUid&&ownerDB===window.fbDB&&ownerUser===window.fbAuth?.currentUser&&!window._impersonacionOriginal;}
  window.chatHeadersSnapshot=function(channel){return currentOwner()?cache[channel]??null:null;};
  window.chatDirectoParaNombre=function(nombre){var entry=Object.entries(window._chatDirectorio||{}).find(function(pair){return pair[1].nombre===nombre;});return entry?window.chatDirectoId(entry[0]):'';};
  window.chatDirectosSnapshot=function(){var ticket=generation;return Promise.resolve({val:function(){if(ticket!==generation||!currentOwner())return {};return Object.fromEntries(Object.entries(cache).filter(function(pair){return pair[0].startsWith('directo_');}));}});};
  window.chatIniciarDirectosSeguros=function(){
    // Firebase entrega el UID antes de que se resuelvan el nombre y el rol.
    if(window._impersonacionOriginal||!window.fbDB||!currentUserUid||window.fbAuth?.currentUser?.uid!==currentUserUid||readyUid!==currentUserUid||!currentUser)return;
    if(currentOwner()){refreshUnreadIdentity();return;}
    if(owner){clearSession();readyUid=currentUserUid;}
    Object.keys(_chatNoLeidos).forEach(function(channel){delete _chatNoLeidos[channel];});
    ownerCurrent=window.SVChatReadModel?.capture?.();ownerDB=window.fbDB;ownerUser=window.fbAuth?.currentUser;
    owner=currentUserUid;ownerName=String(currentUser||'');
    var uid=owner, epoch=++generation, roleReady=false, directoryReady=false;
    function valid(){return generation===epoch&&currentOwner();}
    function receive(channel,messages){
      if(!valid())return;
      cache[channel]=messages.val()||{};
      window.SVChatSearch?.refresh(channel);
      var list=Object.values(cache[channel]),name=sessionName();
      _chatNoLeidos[channel]=list.filter(function(m){return m.autor!==name&&!_chatFueLeido(m,name);}).length;
      chatActualizarBadges();
      var nuevos=chatDetectarMensajesNuevos(channel,list);
      if(!chatEstaLeyendo(channel)&&nuevos.length){var last=nuevos[nuevos.length-1];chatReproducirSonidoNuevo();chatMostrarNotif('Mensaje de '+last.autor,last.texto||'Nuevo adjunto',channel);}
      if(_chatCanal==='directos'&&document.getElementById('chat-modal')?.classList.contains('open'))chatAbrirDirectos(true);
    }
    function syncChannels(){
      if(!valid())return;
      var wanted=new Set(),removed=false;
      if(roleReady&&directoryReady&&window._chatRolServidor){
        if(typeof chatPuedeAccederCanal==='function'){
          for(const group of ['general','tecnicos','admin'])if(chatPuedeAccederCanal(group))wanted.add(group);
        }
        for(const [peer,entry] of Object.entries(window._chatDirectorio)){
          if(peer===uid||!entry||entry.activo===false)continue;
          const channel=window.chatDirectoId(peer);
          if(typeof chatPuedeAccederCanal==='function'&&chatPuedeAccederCanal(channel))wanted.add(channel);
        }
      }
      for(const channel of Object.keys(channelStops))if(!wanted.has(channel)){channelStops[channel]();removed=true;}
      for(const channel of wanted){
        if(channelStops[channel])continue;
        let unsubscribe;
        const active=()=>valid()&&channelStops[channel]===stop;
        function stop(){
          if(channelStops[channel]!==stop)return;
          delete channelStops[channel];delete cache[channel];delete _chatNoLeidos[channel];
          if(typeof _chatUltimoTsPorCanal!=='undefined')delete _chatUltimoTsPorCanal[channel];
          unsubscribe?.();
        }
        channelStops[channel]=stop;
        unsubscribe=window.SVChatReadModel.listenHeaders(channel,function(messages){
          if(active()&&window._chatRolServidor&&chatPuedeAccederCanal(channel))receive(channel,messages);
        },function(){if(active()){stop();if(_chatCanal===channel)window.chatRetirarContenido?.();chatActualizarBadges();}});
        if(!active())unsubscribe?.();
      }
      if(removed){
        if(_chatCanal?.startsWith('directo_')&&!wanted.has(_chatCanal)&&window._chatRolServidor)window.chatRetirarContenido?.();
        chatActualizarBadges();
      }
    }
    function denied(){if(valid()){clearSession();readyUid=uid;}}
    function observe(path,next){
      if(!valid())return;
      const stop=window.fbOnValue(window.fbRef(window.fbDB,path),next,denied);
      if(valid())stops.push(stop);else stop();
    }
    observe('sv_chat_roles/'+uid,function(snap){
      if(!valid())return;
      var role=snap.val();window._chatRolServidor=role?.activo===true&&typeof role.rol==='string'?role.rol:'';
      window._chatAccesoPresencia={uid:uid,activo:role?.activo===true,rol:role?.rol||''};
      document.dispatchEvent?.(new CustomEvent('sisventas:chat-access-changed',{detail:window._chatAccesoPresencia}));
      roleReady=true;syncChannels();
      if(typeof chatAplicarAccesos==='function')chatAplicarAccesos();
    });

    observe('sv_chat_directorio',function(snap){
      if(!valid())return;
      window._chatDirectorio=snap.val()||{};window._chatDirectorioListo=true;
      document.dispatchEvent?.(new CustomEvent('sisventas:chat-directory-ready',{detail:{uid:uid}}));
      directoryReady=true;syncChannels();refreshUnreadIdentity();
    });
  };
  window.cambiarEstadoUsuarioConAccesoChat=function(key,activo){
    var user=(window.usuariosData||[]).find(function(u){return u.fbKey===key;});
    var uid=user&&user.uid||Object.keys(window._chatDirectorio||{}).find(function(id){return window._chatDirectorio[id].usuarioKey===key;});
    if(!key||!uid)return Promise.reject(new Error('No se encontró la identidad de acceso del usuario.'));
    var changes={};
    changes[window.svRutaUsuarios()+'/'+key+'/activo']=activo;
    changes['sv_chat_roles/'+uid+'/activo']=activo;
    changes['sv_chat_directorio/'+uid+'/activo']=activo;
    return window.fbUpdate(window.fbRef(window.fbDB),changes).then(function(result){window.SVUserDirectory?.refresh();return result;});
  };
  window.guardarUsuarioConAccesoChat=function(datos,key){
    var ref=window.fbRef(window.fbDB,window.svRutaUsuarios());
    key=key||window.fbPush(ref).key;
    var existing=(window.usuariosData||[]).find(function(u){return u.fbKey===key;})||{};
    var uid=datos.uid||existing.uid||Object.keys(window._chatDirectorio||{}).find(function(id){return window._chatDirectorio[id].usuarioKey===key;});
    if(!uid)return Promise.reject(new Error('No se encontró la identidad de acceso del usuario.'));
    var changes={};
    // Patch approved profile fields only. Do not resend legacy password copies
    // from a directory snapshot and do not purge real historical fields here.
    ['nombre','login','mail','rol','activo','empleadoFbKey','ts'].forEach(function(field){
      if(datos[field]!==undefined)changes[window.svRutaUsuarios()+'/'+key+'/'+field]=datos[field];
    });
    changes[window.svRutaUsuarios()+'/'+key+'/uid']=uid;
    changes['sv_chat_roles/'+uid]={rol:datos.rol,activo:datos.activo!==false};
    changes['sv_chat_directorio/'+uid]={nombre:datos.nombre,usuarioKey:key,activo:datos.activo!==false};
    return window.fbUpdate(window.fbRef(window.fbDB),changes).then(function(result){window.SVUserDirectory?.refresh();return result;});
  };
  // Inicio por session-ready/chat-ready y apertura del chat; el directorio
  // actualiza la identidad sin sondear la sesión cada segundo.
})();
