// Invitation links carry a private token in the URL fragment.
(function(c,l,a,r,i,t,y){
  if (c[a] || new URLSearchParams(location.hash.slice(1)).has("invite")) return;
  c[a]=function(){(c[a].q=c[a].q||[]).push(arguments)};
  t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
  y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window, document, "clarity", "script", "zrzgbv3c48");
